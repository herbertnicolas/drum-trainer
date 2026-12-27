import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  DatabaseProblem,
  HistoryResult,
  PracticeSession,
  SaveResult,
  SongHistory,
} from '../../src/core/session'
import { classifyProblem } from './database'

interface SessionDatabase {
  saveSession(id: string, session: PracticeSession): Promise<void>
  loadHistory(songId: string): Promise<SongHistory>
}

/**
 * Keeps sessions safe when PostgreSQL is not there. Each one goes to a file first
 * and the file is removed only after the database has it.
 */
export class SessionStore {
  /** Sending runs one at a time, so that a file is never read while it is being removed. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    /** Null when there is no connection string. */
    private readonly database: SessionDatabase | null,
    private readonly pendingDir: string,
  ) {}

  async save(session: PracticeSession): Promise<SaveResult> {
    await mkdir(this.pendingDir, { recursive: true })
    const id = randomUUID()
    // Renaming is atomic: a crash halfway never leaves a broken .json behind.
    const path = join(this.pendingDir, `${id}.json`)
    await writeFile(`${path}.tmp`, JSON.stringify(session), 'utf8')
    await rename(`${path}.tmp`, path)

    const failures = await this.sendPending()
    return { problem: failures.get(id) ?? failures.get('*') ?? null }
  }

  async loadHistory(songId: string): Promise<HistoryResult> {
    if (!this.database) return { history: null, problem: 'not-configured' }
    await this.sendPending()
    try {
      return { history: await this.database.loadHistory(songId), problem: null }
    } catch (error) {
      console.warn('Could not load the history:', error)
      return { history: null, problem: classifyProblem(error) }
    }
  }

  /** Returns what failed, by session id. The key "*" means that nothing could be sent. */
  private sendPending(): Promise<Map<string, DatabaseProblem>> {
    const result = this.queue.then(() => this.sendAll())
    this.queue = result.catch(() => {})
    return result
  }

  private async sendAll(): Promise<Map<string, DatabaseProblem>> {
    const failures = new Map<string, DatabaseProblem>()
    if (!this.database) return failures.set('*', 'not-configured')

    const files = await readdir(this.pendingDir).catch(() => [])
    for (const file of files.filter((name) => name.endsWith('.json'))) {
      const id = file.slice(0, -'.json'.length)
      const path = join(this.pendingDir, file)
      try {
        const session = JSON.parse(await readFile(path, 'utf8')) as PracticeSession
        await this.database.saveSession(id, session)
        await rm(path)
      } catch (error) {
        console.warn(`Could not save session ${id}:`, error)
        const problem = classifyProblem(error)
        // One bad session must not hold the others back, but a missing server stops them all.
        if (problem !== 'other') return failures.set('*', problem)
        failures.set(id, problem)
      }
    }
    return failures
  }
}
