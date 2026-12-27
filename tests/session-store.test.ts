import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classifyProblem } from '../electron/db/database'
import { SessionStore } from '../electron/db/session-store'
import type { PracticeSession } from '../src/core/session'

const session = { song: { id: 'x', title: 'X' } } as PracticeSession

class FakeDatabase {
  error: unknown = null
  badIds = new Set<string>()
  saved: string[] = []
  async saveSession(id: string) {
    if (this.error) throw this.error
    if (this.badIds.has(id)) throw new Error('bad data')
    this.saved.push(id)
  }
  async loadHistory() {
    if (this.error) throw this.error
    return { bestAccuracy: 0.5, recent: [] }
  }
}

let dir: string
let database: FakeDatabase
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'sessions-'))
  database = new FakeDatabase()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => rm(dir, { recursive: true }))

const refused = Object.assign(new Error('refused'), { code: 'ECONNREFUSED' })

describe('SessionStore', () => {
  it('leaves no file behind once the database has the session', async () => {
    expect(await new SessionStore(database, dir).save(session)).toEqual({ problem: null })
    expect(database.saved).toHaveLength(1)
    expect(await readdir(dir)).toEqual([])
  })

  it('keeps sessions while the database is off and sends them when it is back', async () => {
    const store = new SessionStore(database, dir)
    database.error = refused
    expect(await store.save(session)).toEqual({ problem: 'unreachable' })
    expect(await store.save(session)).toEqual({ problem: 'unreachable' })
    expect(await store.loadHistory('x')).toEqual({ history: null, problem: 'unreachable' })
    expect(await readdir(dir)).toHaveLength(2)

    database.error = null
    // A new store, as after opening the app again.
    expect((await new SessionStore(database, dir).loadHistory('x')).problem).toBeNull()
    expect(database.saved).toHaveLength(2)
    expect(await readdir(dir)).toEqual([])
  })

  it('keeps sessions when the database is not configured', async () => {
    expect(await new SessionStore(null, dir).save(session)).toEqual({ problem: 'not-configured' })
    expect(await readdir(dir)).toHaveLength(1)
  })

  it('does not let a bad file hold the others back', async () => {
    await writeFile(join(dir, '0-broken.json'), '{')
    expect(await new SessionStore(database, dir).save(session)).toEqual({ problem: null })
    expect(await readdir(dir)).toEqual(['0-broken.json'])
  })
})

describe('classifyProblem', () => {
  it.each([
    ['ECONNREFUSED', 'unreachable'],
    ['57P01', 'unreachable'],
    ['28P01', 'wrong-password'],
    ['3D000', 'no-database'],
    ['23514', 'other'],
  ])('reads %s as %s', (code, problem) => {
    expect(classifyProblem(Object.assign(new Error(), { code }))).toBe(problem)
  })
})
