import { Pool, type PoolClient } from 'pg'
import type { DatabaseProblem, PracticeSession, SongHistory } from '../../src/core/session'
import practiceSessions from './migrations/001_practice_sessions.sql?raw'

/** Applied in order, once each. Never edit one that has shipped: add another. */
const MIGRATIONS = [{ name: '001_practice_sessions', sql: practiceSessions }]

/** Any number, as long as it is always the same: keeps two migrations from running at once. */
const MIGRATION_LOCK = 720_115
const RECENT_SESSIONS = 5

export class Database {
  private readonly pool: Pool
  private ready: Promise<void> | null = null

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 2, connectionTimeoutMillis: 3000 })
    // Without a listener, stopping PostgreSQL would take the whole app down.
    this.pool.on('error', (error) => console.warn('PostgreSQL connection lost:', error.message))
  }

  /** Saving the same id twice keeps the first, so retrying is safe. */
  async saveSession(id: string, session: PracticeSession): Promise<void> {
    await this.migrate()
    await this.transaction(async (client) => {
      await client.query(
        `INSERT INTO songs (id, title) VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE SET title = excluded.title`,
        [session.song.id, session.song.title],
      )
      const { rowCount } = await client.query(
        `INSERT INTO practice_sessions
           (id, song_id, started_at, module_name, output_name, calibration_ms, bpm,
            good_ms, window_ms, accuracy, best_streak)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO NOTHING`,
        [
          id,
          session.song.id,
          session.startedAt,
          session.moduleName,
          session.outputName,
          session.calibrationMs,
          session.bpm,
          session.goodMs,
          session.windowMs,
          session.accuracy,
          session.bestStreak,
        ],
      )
      if (rowCount === 0) return

      await client.query(
        `INSERT INTO hits (session_id, position, piece, time_ms, velocity, result)
         SELECT $1, position, piece, "timeMs", velocity, result
         FROM jsonb_to_recordset($2::jsonb) AS hit
           (position integer, piece text, "timeMs" double precision, velocity smallint, result text)`,
        [id, JSON.stringify(session.hits.map((hit, position) => ({ ...hit, position })))],
      )
      await client.query(
        `INSERT INTO note_results
           (session_id, note_id, piece, time_ms, result, delta_ms, wrong_articulation)
         SELECT $1, "noteId", piece, "timeMs", result, "deltaMs", "wrongArticulation"
         FROM jsonb_to_recordset($2::jsonb) AS note
           ("noteId" integer, piece text, "timeMs" double precision, result text,
            "deltaMs" double precision, "wrongArticulation" boolean)`,
        [id, JSON.stringify(session.notes)],
      )
    })
  }

  async loadHistory(songId: string): Promise<SongHistory> {
    await this.migrate()
    const best = await this.pool.query<{ accuracy: number | null }>(
      'SELECT max(accuracy) AS accuracy FROM practice_sessions WHERE song_id = $1',
      [songId],
    )
    const recent = await this.pool.query<{ started_at: Date; accuracy: number }>(
      `SELECT started_at, accuracy FROM practice_sessions
       WHERE song_id = $1 ORDER BY started_at DESC LIMIT $2`,
      [songId, RECENT_SESSIONS],
    )
    return {
      bestAccuracy: best.rows[0]?.accuracy ?? null,
      recent: recent.rows.map((row) => ({
        startedAt: row.started_at.toISOString(),
        accuracy: row.accuracy,
      })),
    }
  }

  async close(): Promise<void> {
    await this.pool.end()
  }

  /** Runs once per app start. A failure is forgotten, so the next call tries again. */
  private migrate(): Promise<void> {
    this.ready ??= this.runMigrations().catch((error: unknown) => {
      this.ready = null
      throw error
    })
    return this.ready
  }

  private async runMigrations(): Promise<void> {
    await this.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK])
      await client.query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
           name text PRIMARY KEY,
           applied_at timestamptz NOT NULL DEFAULT now()
         )`,
      )
      const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations')
      const applied = new Set(rows.map((row) => row.name))
      for (const { name, sql } of MIGRATIONS) {
        if (applied.has(name)) continue
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name])
      }
    })
  }

  private async transaction(run: (client: PoolClient) => Promise<void>): Promise<void> {
    const client = await this.pool.connect()
    let failure: Error | undefined
    try {
      await client.query('BEGIN')
      await run(client)
      await client.query('COMMIT')
    } catch (error) {
      failure = error as Error
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      // After a failure, the connection may be broken: drop it instead of reusing it.
      client.release(failure)
    }
  }
}

/** Turns a PostgreSQL or network error into something the screen can explain. */
export function classifyProblem(error: unknown): DatabaseProblem {
  const { code = '', message = '' } = (error ?? {}) as { code?: string; message?: string }
  if (code === '28P01' || code === '28000') return 'wrong-password'
  if (code === '3D000') return 'no-database'
  // Class 08 is a connection failure; 57P0x means the server is stopping or starting.
  const unreachable = /^(ECONN|ETIMEDOUT|EPIPE|ENOTFOUND|08|57P0)/.test(code)
  if (unreachable || /timeout|Connection terminated/i.test(message)) return 'unreachable'
  return 'other'
}
