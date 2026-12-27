import type { HitJudgement, NoteJudgement } from './evaluator'
import { median } from './stats'

/** Running totals of a practice session. */
export class Score {
  readonly counts = { good: 0, early: 0, late: 0, missed: 0, extra: 0 }
  wrongArticulation = 0
  /** Right notes in a row. Anything else breaks it. */
  streak = 0
  bestStreak = 0
  private deltas: number[] = []

  add(judgement: NoteJudgement | HitJudgement): void {
    if (judgement.type === 'ignored') return
    this.counts[judgement.type]++
    this.streak = judgement.type === 'good' ? this.streak + 1 : 0
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    if ('deltaMs' in judgement) {
      this.deltas.push(judgement.deltaMs)
      if (judgement.wrongArticulation) this.wrongArticulation++
    }
  }

  /** Notes and extra hits judged so far. */
  get total(): number {
    return Object.values(this.counts).reduce((sum, count) => sum + count, 0)
  }

  /** From 0 to 1. Extra hits count against it, so hitting everything does not pay off. */
  get accuracy(): number {
    return this.total === 0 ? 0 : this.counts.good / this.total
  }

  /** Negative when the player tends to rush. */
  get medianDeltaMs(): number | null {
    return median(this.deltas)
  }
}
