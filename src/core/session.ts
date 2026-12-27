import type { HitJudgement, NoteJudgement } from './evaluator'
import type { PieceId } from './pieces'

/** A finished practice session, as it goes from the screen to the database. */
export interface PracticeSession {
  song: { id: string; title: string }
  /** ISO 8601. */
  startedAt: string
  moduleName: string
  outputName: string
  calibrationMs: number | null
  bpm: number
  goodMs: number
  windowMs: number
  accuracy: number
  bestStreak: number
  hits: SessionHit[]
  notes: SessionNote[]
}

export interface SessionHit {
  piece: PieceId
  /** On the song clock, before discounting the calibration. */
  timeMs: number
  velocity: number
  result: HitJudgement['type']
}

export interface SessionNote {
  noteId: number
  piece: PieceId
  timeMs: number
  result: NoteJudgement['type']
  deltaMs: number | null
  wrongArticulation: boolean
}

export interface SongHistory {
  bestAccuracy: number | null
  /** Newest first. */
  recent: { startedAt: string; accuracy: number }[]
}

export type DatabaseProblem = 'not-configured' | 'unreachable' | 'wrong-password' | 'no-database' | 'other'

export interface SaveResult {
  /** Null when the session is in the database. Otherwise it waits in a file. */
  problem: DatabaseProblem | null
}

export interface HistoryResult {
  history: SongHistory | null
  problem: DatabaseProblem | null
}
