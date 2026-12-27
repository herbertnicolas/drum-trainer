import type { PieceId } from '../core/pieces'
import type { Hit } from '../core/types'

const SAMPLE_URLS = import.meta.glob<string>('./samples/*.ogg', {
  query: '?inline',
  import: 'default',
  eager: true,
})

/** The samples share the same peak, so cymbals need taming to sit under the drums. */
const PIECE_GAIN: Record<PieceId, number> = {
  kick: 1,
  snare: 0.85,
  'snare-rim': 0.6,
  'tom-1': 0.8,
  'tom-2': 0.8,
  'floor-tom': 0.9,
  'hihat-closed': 0.45,
  'hihat-half-open': 0.45,
  'hihat-open': 0.45,
  'hihat-pedal': 0.35,
  'crash-1': 0.6,
  'crash-2': 0.6,
  ride: 0.5,
  'ride-bell': 0.5,
}

const CHOKES_OPEN_HIHAT: readonly PieceId[] = ['hihat-closed', 'hihat-pedal', 'hihat-open']
const CHOKE_S = 0.04

const sampleOf = (piece: PieceId): PieceId => (piece === 'hihat-half-open' ? 'hihat-open' : piece)

/** Modules send most hits at low velocities; the curve keeps soft ones audible. */
export const velocityGain = (velocity: number): number => (velocity / 127) ** 0.8

/** Plays each hit through the computer, for whoever is not listening to the module. */
export class DrumKit {
  /** Kept open while on: starting a context at each hit would add delay. */
  private readonly context = new AudioContext({ latencyHint: 'interactive' })
  private readonly master = this.context.createGain()
  private readonly buffers = new Map<string, AudioBuffer>()
  private openHihat: GainNode | null = null
  private enabled = false

  constructor() {
    this.master.connect(this.context.destination)
  }

  async load(): Promise<void> {
    await Promise.all(
      Object.entries(SAMPLE_URLS).map(async ([path, dataUrl]) => {
        const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
        const name = path.slice(path.lastIndexOf('/') + 1, -'.ogg'.length)
        this.buffers.set(name, await this.context.decodeAudioData(bytes.buffer))
      }),
    )
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    void (enabled ? this.context.resume() : this.context.suspend())
  }

  /** From 0 to 1. */
  setVolume(volume: number): void {
    this.master.gain.value = volume
  }

  play({ piece, velocity }: Pick<Hit, 'piece' | 'velocity'>): void {
    if (!this.enabled) return
    if (CHOKES_OPEN_HIHAT.includes(sampleOf(piece))) this.chokeHihat()
    const buffer = this.buffers.get(sampleOf(piece))
    if (!buffer) return

    const source = this.context.createBufferSource()
    source.buffer = buffer
    const gain = this.context.createGain()
    gain.gain.value = PIECE_GAIN[piece] * velocityGain(velocity)
    source.connect(gain).connect(this.master)
    source.start()
    if (sampleOf(piece) === 'hihat-open') this.openHihat = gain
  }

  private chokeHihat(): void {
    this.openHihat?.gain.setTargetAtTime(0, this.context.currentTime, CHOKE_S / 3)
    this.openHihat = null
  }
}
