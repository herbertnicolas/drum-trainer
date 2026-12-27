import { median } from './stats'

/**
 * Converts `performance.now()` times, used by MIDI events, to the audio clock.
 * The two clocks drift apart and single readings are jittery, so it uses the
 * median offset of the most recent readings.
 */
export class ClockSync {
  private offsets: number[] = []
  private offset: number | null = null

  constructor(private readonly size = 80) {}

  addReading(audioMs: number, performanceMs: number): void {
    this.offsets.push(audioMs - performanceMs)
    if (this.offsets.length > this.size) this.offsets.shift()
    this.offset = median(this.offsets)
  }

  /** Null until the first reading. */
  toAudioMs(performanceMs: number): number | null {
    return this.offset === null ? null : performanceMs + this.offset
  }
}
