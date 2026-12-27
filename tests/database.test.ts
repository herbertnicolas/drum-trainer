import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readSetting } from '../electron/db/config'
import { Database } from '../electron/db/database'
import type { PracticeSession } from '../src/core/session'

const url = readSetting('DATABASE_URL_TEST', [process.cwd()])
const ID = '00000000-0000-4000-8000-000000000001'

const createSession = (accuracy: number, startedAt: string): PracticeSession => ({
  song: { id: 'rock', title: 'Rock' },
  startedAt,
  moduleName: 'Aroma TDX-15S',
  outputName: 'Alto-falantes',
  calibrationMs: null,
  bpm: 80,
  goodMs: 50,
  windowMs: 100,
  accuracy,
  bestStreak: 3,
  hits: [
    { piece: 'kick', timeMs: 12.5, velocity: 90, result: 'good' },
    { piece: 'snare', timeMs: 400, velocity: 12, result: 'extra' },
  ],
  notes: [
    { noteId: 0, piece: 'kick', timeMs: 0, result: 'good', deltaMs: 12.5, wrongArticulation: false },
    { noteId: 1, piece: 'snare', timeMs: 750, result: 'missed', deltaMs: null, wrongArticulation: false },
  ],
})

// Needs PostgreSQL: the setup script creates the test database and its address in .env.
describe.skipIf(!url)('Database', () => {
  let database: Database
  let client: Client

  beforeAll(async () => {
    // Everything in this database is erased, so never accept one that is not for tests.
    if (!new URL(url!).pathname.endsWith('_test')) throw new Error('Not a test database')
    client = new Client({ connectionString: url! })
    await client.connect()
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
    database = new Database(url!)
  })
  afterAll(async () => {
    await database?.close()
    await client?.end()
  })

  it('creates the tables and starts empty', async () => {
    expect(await database.loadHistory('rock')).toEqual({ bestAccuracy: null, recent: [] })
  })

  it('saves a session with its hits and notes, only once', async () => {
    const session = createSession(0.5, '2026-01-01T10:00:00.000Z')
    await database.saveSession(ID, session)
    await database.saveSession(ID, session)
    const { rows } = await client.query(
      `SELECT (SELECT count(*)::int FROM practice_sessions) AS sessions,
              (SELECT json_agg(h ORDER BY position) FROM hits h) AS hits,
              (SELECT json_agg(n ORDER BY note_id) FROM note_results n) AS notes`,
    )
    expect(rows[0].sessions).toBe(1)
    expect(rows[0].hits).toMatchObject([
      { position: 0, piece: 'kick', time_ms: 12.5, velocity: 90, result: 'good' },
      { position: 1, piece: 'snare', result: 'extra' },
    ])
    expect(rows[0].notes).toMatchObject([
      { note_id: 0, delta_ms: 12.5, result: 'good' },
      { note_id: 1, delta_ms: null, result: 'missed' },
    ])
  })

  it('returns the best accuracy and the newest sessions first', async () => {
    const id = (n: number) => ID.replace(/1$/, String(n))
    await database.saveSession(id(2), createSession(0.9, '2026-01-02T10:00:00.000Z'))
    await database.saveSession(id(3), createSession(0.7, '2026-01-03T10:00:00.000Z'))
    const history = await database.loadHistory('rock')
    expect(history.bestAccuracy).toBe(0.9)
    expect(history.recent.map((r) => r.accuracy)).toEqual([0.7, 0.9, 0.5])
  })

  it('saves nothing when part of the session is invalid', async () => {
    const session = createSession(1, '2026-01-04T10:00:00.000Z')
    session.notes.push(session.notes[0]!)
    await expect(database.saveSession(ID.replace(/1$/, '9'), session)).rejects.toThrow()
    expect((await database.loadHistory('rock')).recent).toHaveLength(3)
  })

  it('does not run the migrations again on the next start', async () => {
    const second = new Database(url!)
    expect((await second.loadHistory('rock')).recent).toHaveLength(3)
    await second.close()
  })
})
