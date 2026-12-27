import { ClockSync } from '../core/clock-sync'

export interface TransportOptions {
  bpm: number
  beatsPerBar: number
  countInBeats: number
  /** Beats after the count-in. */
  beats: number
}

const TICK_MS = 25
const SCHEDULE_AHEAD_S = 0.2
const START_DELAY_S = 0.3

function createClick(context: AudioContext, frequency: number): AudioBuffer {
  const length = Math.round(context.sampleRate * 0.04)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) {
    const t = i / context.sampleRate
    samples[i] = Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t * 90) * 0.7
  }
  return buffer
}

/**
 * Plays the metronome and owns the song clock. Audio is the reference: everything
 * else asks here what the song position was at a given `performance.now()` time.
 */
export class Transport {
  private readonly sync = new ClockSync()
  private readonly accent: AudioBuffer
  private readonly click: AudioBuffer
  private readonly beatS: number
  /** Audio time of the first beat after the count-in. */
  private readonly zeroS: number
  private readonly timer: ReturnType<typeof setInterval>
  private nextBeat: number

  private constructor(
    private readonly context: AudioContext,
    private readonly options: TransportOptions,
  ) {
    this.accent = createClick(context, 1600)
    this.click = createClick(context, 1000)
    this.beatS = 60 / options.bpm
    this.nextBeat = -options.countInBeats
    this.zeroS = context.currentTime + START_DELAY_S + options.countInBeats * this.beatS
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.tick()
  }

  /** A new context each time picks up the current output device and a clean clock. */
  static async start(options: TransportOptions): Promise<Transport> {
    const context = new AudioContext({ latencyHint: 'interactive' })
    try {
      await context.resume()
      return new Transport(context, options)
    } catch (error) {
      void context.close()
      throw error
    }
  }

  /** Song position heard at `performanceMs`. Null while the audio is still starting. */
  songMsAt(performanceMs: number): number | null {
    const audioMs = this.sync.toAudioMs(performanceMs)
    return audioMs === null ? null : audioMs - this.zeroS * 1000
  }

  stop(): void {
    clearInterval(this.timer)
    void this.context.close()
  }

  private tick(): void {
    const { contextTime, performanceTime } = this.context.getOutputTimestamp()
    // Both are zero until the device plays its first block.
    if (contextTime && performanceTime) this.sync.addReading(contextTime * 1000, performanceTime)

    const { beats, beatsPerBar } = this.options
    const horizon = this.context.currentTime + SCHEDULE_AHEAD_S
    while (this.nextBeat < beats) {
      const time = this.zeroS + this.nextBeat * this.beatS
      if (time > horizon) break
      const source = this.context.createBufferSource()
      source.buffer = this.nextBeat % beatsPerBar === 0 ? this.accent : this.click
      source.connect(this.context.destination)
      source.start(Math.max(time, 0))
      this.nextBeat++
    }
  }
}
