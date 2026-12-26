import type { MidiMessage } from '../core/types'

export interface RecordedEvent {
  /** Milliseconds since the recording started. */
  t: number
  bytes: number[]
  /** Piece the player said they were hitting. */
  piece: string | null
}

export interface Recording {
  version: 1
  device: string
  startedAt: string
  events: RecordedEvent[]
}

/** Stores raw messages: the module profile is derived later, with nothing lost. */
export class Recorder {
  private events: RecordedEvent[] = []
  piece: string | null = null

  constructor(
    private readonly device: string,
    private readonly startMs: number,
    private readonly startedAt: Date,
  ) {}

  add(message: MidiMessage): void {
    this.events.push({
      t: Math.round((message.timeMs - this.startMs) * 1000) / 1000,
      bytes: message.bytes,
      piece: this.piece,
    })
  }

  get count(): number {
    return this.events.length
  }

  finish(): Recording {
    return {
      version: 1,
      device: this.device,
      startedAt: this.startedAt.toISOString(),
      events: this.events,
    }
  }
}
