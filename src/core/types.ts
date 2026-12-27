import type { PieceId } from './pieces'

/** Raw MIDI message, timestamped on the `performance.now()` clock. */
export interface MidiMessage {
  timeMs: number
  bytes: number[]
}

export type MidiEvent =
  | { type: 'note'; channel: number; note: number; velocity: number }
  | { type: 'note-off'; channel: number; note: number }
  | { type: 'control'; channel: number; controller: number; value: number }
  | { type: 'pressure'; channel: number; note: number; value: number }
  | { type: 'other' }

/** A stroke on a known piece, whatever the module that sent it. */
export interface Hit {
  piece: PieceId
  timeMs: number
  velocity: number
}

/** A note the player should hit, on the song clock: zero is the first beat. */
export interface ExpectedNote {
  id: number
  piece: PieceId
  timeMs: number
}
