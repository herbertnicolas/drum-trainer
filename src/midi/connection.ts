import type { MidiMessage } from '../core/types'
import { isNoise } from './message'

export type ConnectionState =
  | { type: 'starting' }
  | { type: 'no-access'; detail: string }
  | { type: 'no-device' }
  | { type: 'disconnected'; name: string }
  | { type: 'port-busy'; name: string; detail: string }
  | { type: 'connected'; name: string }

export interface Device {
  id: string
  name: string
}

interface Options {
  requestAccess: () => Promise<MIDIAccess>
  onStateChange: (state: ConnectionState, devices: Device[]) => void
  onMessage: (message: MidiMessage) => void
  /** Name of the device used last time, if any. */
  preferredName?: string | null
}

const nameOf = (port: MIDIInput): string => port.name?.trim() || 'Dispositivo MIDI sem nome'

/**
 * Keeps one MIDI input open and reopens it when the cable comes back.
 * Devices are matched by name, because the id can change with the USB port.
 */
export class MidiConnection {
  private access: MIDIAccess | null = null
  private current: MIDIInput | null = null
  private desiredName: string | null
  private opening: MIDIInput | null = null
  /** Only the most recent attempt may change the state. */
  private attempt = 0
  private state: ConnectionState = { type: 'starting' }

  constructor(private readonly options: Options) {
    this.desiredName = options.preferredName ?? null
  }

  async start(): Promise<void> {
    this.setState({ type: 'starting' })
    try {
      this.access = await this.options.requestAccess()
    } catch (error) {
      this.setState({ type: 'no-access', detail: String(error) })
      return
    }
    this.access.onstatechange = () => void this.sync()
    await this.sync()
  }

  async select(id: string): Promise<void> {
    const port = this.ports().find((p) => p.id === id)
    if (!port) return
    this.desiredName = nameOf(port)
    await this.open(port)
  }

  async retry(): Promise<void> {
    if (!this.access) return this.start()
    this.releaseCurrent()
    await this.sync()
  }

  private ports(): MIDIInput[] {
    if (!this.access) return []
    return [...this.access.inputs.values()].filter((p) => p.state === 'connected')
  }

  private async sync(): Promise<void> {
    const ports = this.ports()

    if (this.current && ports.includes(this.current)) {
      this.setState(this.state)
      return
    }
    if (this.current) this.releaseCurrent()

    // With no earlier choice, take the first input. With one, wait for it:
    // silently switching to another device mid-practice would be confusing.
    const target = this.desiredName
      ? ports.find((p) => nameOf(p) === this.desiredName)
      : ports[0]

    if (target) {
      if (target !== this.opening) await this.open(target)
      return
    }
    this.attempt++
    this.opening = null
    this.setState(
      this.desiredName ? { type: 'disconnected', name: this.desiredName } : { type: 'no-device' },
    )
  }

  private async open(port: MIDIInput): Promise<void> {
    const attempt = ++this.attempt
    if (this.current !== port) this.releaseCurrent()
    this.opening = port
    const name = nameOf(port)
    try {
      await port.open()
    } catch (error) {
      if (attempt !== this.attempt) return
      this.opening = null
      this.setState({ type: 'port-busy', name, detail: String(error) })
      return
    }
    if (attempt !== this.attempt) {
      if (port !== this.opening && port !== this.current) void port.close()
      return
    }
    this.opening = null
    this.current = port
    this.desiredName = name
    port.onmidimessage = (event) => {
      if (!event.data || isNoise(event.data)) return
      this.options.onMessage({ timeMs: event.timeStamp, bytes: Array.from(event.data) })
    }
    this.setState({ type: 'connected', name })
  }

  private releaseCurrent(): void {
    if (!this.current) return
    this.current.onmidimessage = null
    // Closing frees the port for other programs; if the cable is gone, there is nothing to close.
    void this.current.close().catch(() => {})
    this.current = null
  }

  private setState(state: ConnectionState): void {
    this.state = state
    const devices = this.ports().map((p) => ({ id: p.id, name: nameOf(p) }))
    this.options.onStateChange(state, devices)
  }
}
