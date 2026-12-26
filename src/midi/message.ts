import type { MidiEvent } from '../core/types'

/**
 * Many modules send clock (0xF8) and active sensing (0xFE) nonstop,
 * and neither says anything about what was played.
 */
export function isNoise(bytes: ArrayLike<number>): boolean {
  return bytes.length === 0 || bytes[0] === 0xf8 || bytes[0] === 0xfe
}

export function parseMessage(bytes: ArrayLike<number>): MidiEvent {
  const [status = 0, data1 = 0, data2 = 0] = Array.from(bytes)
  const channel = (status & 0x0f) + 1

  switch (status & 0xf0) {
    case 0x90:
      // Per the MIDI spec, a "note on" with zero velocity means "note off".
      return data2 === 0
        ? { type: 'note-off', channel, note: data1 }
        : { type: 'note', channel, note: data1, velocity: data2 }
    case 0x80:
      return { type: 'note-off', channel, note: data1 }
    case 0xa0:
      // Many modules use this for choking a cymbal by hand.
      return { type: 'pressure', channel, note: data1, value: data2 }
    case 0xb0:
      return { type: 'control', channel, controller: data1, value: data2 }
    default:
      return { type: 'other' }
  }
}
