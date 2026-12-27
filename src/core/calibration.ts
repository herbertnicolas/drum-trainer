import { median, percentile } from './stats'

export type CalibrationResult =
  | { ok: true; offsetMs: number; spreadMs: number }
  | { ok: false; reason: 'too-few-hits' | 'unsteady' }

const MIN_MATCHED_RATIO = 0.75
/** Half of the hits must fall inside this range. */
const MAX_SPREAD_MS = 40

/**
 * Finds how far from the click the player's hits land. That gap adds up audio
 * delay, MIDI delay and the player's own habit, and all three should be discounted.
 */
export function calibrate(
  hitTimesMs: readonly number[],
  beatTimesMs: readonly number[],
): CalibrationResult {
  const beatMs = beatTimesMs.length > 1 ? beatTimesMs[1]! - beatTimesMs[0]! : Infinity
  const deltas = beatTimesMs.flatMap((beat) => {
    const candidates = hitTimesMs
      .map((time) => time - beat)
      .filter((delta) => Math.abs(delta) < beatMs / 2)
      .sort((a, b) => Math.abs(a) - Math.abs(b))
    return candidates.slice(0, 1)
  })

  if (deltas.length === 0 || deltas.length < beatTimesMs.length * MIN_MATCHED_RATIO) {
    return { ok: false, reason: 'too-few-hits' }
  }
  const spreadMs = percentile(deltas, 0.75)! - percentile(deltas, 0.25)!
  if (spreadMs > MAX_SPREAD_MS) return { ok: false, reason: 'unsteady' }
  return { ok: true, offsetMs: median(deltas)!, spreadMs }
}
