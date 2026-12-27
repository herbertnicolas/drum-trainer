import tdx15s from '../../profiles/aroma-tdx15s.json'
import { isPieceId, type PieceId } from '../core/pieces'
import type { Hit, MidiMessage } from '../core/types'
import { parseMessage } from './message'

export interface ModuleProfile {
  name: string
  /** Text found in the MIDI port name. Windows may add a prefix such as "2- ". */
  deviceNames: string[]
  notes: ReadonlyMap<number, PieceId>
  doubleTrigger: {
    windowMs: number
    /** A repeat this much softer than the previous hit, or softer, is a rebound. */
    maxVelocityRatio: number
  }
}

interface RawProfile {
  name: string
  deviceNames: string[]
  notes: Record<string, string>
  doubleTrigger: { windowMs: number; maxVelocityRatio: number }
}

/** Profiles are data, so a typo must fail loudly instead of silently dropping hits. */
export function loadProfile(raw: RawProfile): ModuleProfile {
  const notes = new Map<number, PieceId>()
  for (const [key, piece] of Object.entries(raw.notes)) {
    const note = Number(key)
    if (!Number.isInteger(note) || note < 0 || note > 127) {
      throw new Error(`Profile ${raw.name}: invalid MIDI note "${key}"`)
    }
    if (!isPieceId(piece)) throw new Error(`Profile ${raw.name}: unknown piece "${piece}"`)
    notes.set(note, piece)
  }
  return { ...raw, notes }
}

const PROFILES = [loadProfile(tdx15s)]

export function findProfile(deviceName: string): ModuleProfile | null {
  return PROFILES.find((p) => p.deviceNames.some((name) => deviceName.includes(name))) ?? null
}

export type MappedMessage =
  | { type: 'hit'; hit: Hit }
  | { type: 'double-trigger'; piece: PieceId }
  | { type: 'unmapped' }
  | { type: 'not-a-hit' }

/** Turns raw messages from one module into hits, dropping double triggers. */
export class HitMapper {
  /** Last accepted hit per note. */
  private readonly lastHits = new Map<number, Hit>()

  constructor(readonly profile: ModuleProfile) {}

  map(message: MidiMessage): MappedMessage {
    const event = parseMessage(message.bytes)
    if (event.type !== 'note') return { type: 'not-a-hit' }

    const piece = this.profile.notes.get(event.note)
    if (!piece) return { type: 'unmapped' }

    // Speed alone cannot tell a rebound from a fast roll, so the hit must also be softer.
    const { windowMs, maxVelocityRatio } = this.profile.doubleTrigger
    const last = this.lastHits.get(event.note)
    if (
      last &&
      message.timeMs - last.timeMs <= windowMs &&
      event.velocity <= last.velocity * maxVelocityRatio
    ) {
      return { type: 'double-trigger', piece }
    }

    const hit: Hit = { piece, timeMs: message.timeMs, velocity: event.velocity }
    this.lastHits.set(event.note, hit)
    return { type: 'hit', hit }
  }
}
