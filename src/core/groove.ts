import type { PieceId } from './pieces'
import type { ExpectedNote } from './types'

export const BEATS_PER_BAR = 4

/** Basic rock beat in 4/4: hi-hat on eighths, kick on 1 and 3, snare on 2 and 4. */
export function createRockBeat(bpm: number, bars: number): ExpectedNote[] {
  const eighthMs = 60_000 / bpm / 2
  const notes: ExpectedNote[] = []
  const add = (piece: PieceId, eighth: number) =>
    notes.push({ id: notes.length, piece, timeMs: eighth * eighthMs })

  for (let eighth = 0; eighth < bars * BEATS_PER_BAR * 2; eighth++) {
    add('hihat-closed', eighth)
    if (eighth % 4 === 0) add('kick', eighth)
    if (eighth % 4 === 2) add('snare', eighth)
  }
  return notes
}
