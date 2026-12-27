import { laneOf, sameArticulation, type LaneId } from './lanes'
import type { ExpectedNote, Hit } from './types'

export interface EvaluatorOptions {
  /** Up to this deviation, the note is right. */
  goodMs: number
  /** Up to this deviation, the note is early or late. Beyond it, the hit does not count. */
  windowMs: number
  /** Extra wait before calling a miss, because MIDI messages arrive slightly late. */
  graceMs: number
}

export const DEFAULT_OPTIONS: EvaluatorOptions = { goodMs: 50, windowMs: 100, graceMs: 50 }

export type NoteJudgement =
  | {
      type: 'good' | 'early' | 'late'
      noteId: number
      /** Negative when early. */
      deltaMs: number
      /** Right lane, wrong articulation: an open hi-hat instead of a closed one, for example. */
      wrongArticulation: boolean
    }
  | { type: 'missed'; noteId: number }

export type HitJudgement = Exclude<NoteJudgement, { type: 'missed' }> | { type: 'extra' } | { type: 'ignored' }

interface PendingNote {
  note: ExpectedNote
  /** After this moment, no hit can match the note anymore. */
  expiresMs: number
  done: boolean
}

/**
 * Compares hits with the expected notes. Pure: every time comes from the caller,
 * on the song clock, so it runs the same with a kit, a recording or a test.
 */
export class Evaluator {
  private readonly lanes = new Map<LaneId, PendingNote[]>()
  private readonly byExpiry: PendingNote[]
  private nextToExpire = 0
  private readonly startMs: number
  private readonly endMs: number

  constructor(
    notes: readonly ExpectedNote[],
    private readonly options: EvaluatorOptions = DEFAULT_OPTIONS,
  ) {
    const sorted = [...notes].sort((a, b) => a.timeMs - b.timeMs)
    for (const note of sorted) {
      const lane = this.lanes.get(laneOf(note.piece)) ?? []
      lane.push({ note, expiresMs: note.timeMs + options.windowMs, done: false })
      this.lanes.set(laneOf(note.piece), lane)
    }
    for (const lane of this.lanes.values()) {
      lane.forEach((pending, i) => {
        const next = lane[i + 1]
        // In fast passages, the window ends halfway to the next note.
        if (next) {
          const halfway = (pending.note.timeMs + next.note.timeMs) / 2
          pending.expiresMs = Math.min(pending.expiresMs, halfway)
        }
      })
    }
    this.byExpiry = [...this.lanes.values()].flat().sort((a, b) => a.expiresMs - b.expiresMs)
    this.startMs = (sorted[0]?.timeMs ?? 0) - options.windowMs
    this.endMs = (sorted.at(-1)?.timeMs ?? 0) + options.windowMs
  }

  hit(hit: Hit): HitJudgement {
    const nearest = this.nearest(laneOf(hit.piece), hit.timeMs)
    const deltaMs = nearest ? hit.timeMs - nearest.note.timeMs : Infinity

    if (nearest && !nearest.done && Math.abs(deltaMs) <= this.options.windowMs) {
      nearest.done = true
      const { goodMs } = this.options
      return {
        type: Math.abs(deltaMs) <= goodMs ? 'good' : deltaMs < 0 ? 'early' : 'late',
        noteId: nearest.note.id,
        deltaMs,
        wrongArticulation: !sameArticulation(hit.piece, nearest.note.piece),
      }
    }
    // Closing the hi-hat with the foot sends a note of its own; it is not a mistake.
    if (hit.piece === 'hihat-pedal') return { type: 'ignored' }
    // Warming up during the count-in, or a last flourish, is not a mistake either.
    if (hit.timeMs < this.startMs || hit.timeMs > this.endMs) return { type: 'ignored' }
    return { type: 'extra' }
  }

  /** Reports the notes that can no longer be hit at `nowMs`. */
  advance(nowMs: number): NoteJudgement[] {
    const missed: NoteJudgement[] = []
    while (this.nextToExpire < this.byExpiry.length) {
      const pending = this.byExpiry[this.nextToExpire]!
      if (pending.expiresMs + this.options.graceMs >= nowMs) break
      this.nextToExpire++
      if (pending.done) continue
      pending.done = true
      missed.push({ type: 'missed', noteId: pending.note.id })
    }
    return missed
  }

  /** On a tie, the earlier note wins. */
  private nearest(laneId: LaneId, timeMs: number): PendingNote | undefined {
    const lane = this.lanes.get(laneId)
    if (!lane) return undefined
    let low = 0
    let high = lane.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (lane[middle]!.note.timeMs < timeMs) low = middle + 1
      else high = middle
    }
    const before = lane[low - 1]
    const after = lane[low]
    if (!before || !after) return before ?? after
    return timeMs - before.note.timeMs <= after.note.timeMs - timeMs ? before : after
  }
}
