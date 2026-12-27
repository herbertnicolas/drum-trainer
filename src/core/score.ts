import type { HitJudgement, NoteJudgement } from './evaluator'
import { median } from './stats'

/** Running totals of a practice session. */
export class Score {
  readonly counts = { good: 0, early: 0, late: 0, missed: 0, extra: 0 }
  wrongArticulation = 0
  private deltas: number[] = []

  add(judgement: NoteJudgement | HitJudgement): void {
    if (judgement.type === 'ignored') return
    this.counts[judgement.type]++
    if ('deltaMs' in judgement) {
      this.deltas.push(judgement.deltaMs)
      if (judgement.wrongArticulation) this.wrongArticulation++
    }
  }

  /** Share of the expected notes played right, from 0 to 1. */
  get accuracy(): number {
    const { good, early, late, missed } = this.counts
    const total = good + early + late + missed
    return total === 0 ? 0 : good / total
  }

  get medianDeltaMs(): number | null {
    return median(this.deltas)
  }
}
