import type { MidiMessage } from '../core/types'
import { parseMessage } from './message'

export interface SignalStats {
  key: string
  type: 'note' | 'control' | 'pressure'
  number: number
  channel: number
  count: number
  min: number
  max: number
  last: number
  /** Shortest gap between two hits: very low values suggest double triggering. */
  minIntervalMs: number | null
  lastTimeMs: number
}

/** Groups what the module sends by note or controller. */
export class SignalSummary {
  private signals = new Map<string, SignalStats>()

  add({ timeMs, bytes }: MidiMessage): void {
    const event = parseMessage(bytes)
    if (event.type === 'note-off' || event.type === 'other') return

    const number = event.type === 'control' ? event.controller : event.note
    const value = event.type === 'note' ? event.velocity : event.value
    const key = `${event.type}-${event.channel}-${number}`
    const existing = this.signals.get(key)

    if (!existing) {
      this.signals.set(key, {
        key,
        type: event.type,
        number,
        channel: event.channel,
        count: 1,
        min: value,
        max: value,
        last: value,
        minIntervalMs: null,
        lastTimeMs: timeMs,
      })
      return
    }

    const interval = timeMs - existing.lastTimeMs
    existing.count++
    existing.min = Math.min(existing.min, value)
    existing.max = Math.max(existing.max, value)
    existing.last = value
    existing.minIntervalMs = Math.min(existing.minIntervalMs ?? Infinity, interval)
    existing.lastTimeMs = timeMs
  }

  list(): SignalStats[] {
    return [...this.signals.values()].sort(
      (a, b) => b.type.localeCompare(a.type) || a.channel - b.channel || a.number - b.number,
    )
  }

  clear(): void {
    this.signals.clear()
  }
}
