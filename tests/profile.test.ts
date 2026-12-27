import { describe, expect, it } from 'vitest'
import { findProfile, HitMapper, loadProfile, type ModuleProfile } from '../src/midi/profile'
import recording from './fixtures/tdx15s-recording.json'

const profile = findProfile('TDX-DRUM') as ModuleProfile
const hitAt = (timeMs: number, note: number, velocity: number) => ({
  timeMs,
  bytes: [0x99, note, velocity],
})

describe('findProfile', () => {
  it('recognizes the TDX-15S, even with a Windows prefix', () => {
    expect(findProfile('TDX-DRUM')?.name).toBe('Aroma TDX-15S')
    expect(findProfile('2- TDX-DRUM')?.name).toBe('Aroma TDX-15S')
  })
  it('returns null for an unknown module', () => {
    expect(findProfile('Keyboard')).toBeNull()
  })
})

describe('loadProfile', () => {
  const raw = { name: 'x', deviceNames: [], doubleTrigger: { windowMs: 1, maxVelocityRatio: 1 } }
  it('rejects unknown pieces and invalid notes', () => {
    expect(() => loadProfile({ ...raw, notes: { 36: 'kik' } })).toThrow('unknown piece')
    expect(() => loadProfile({ ...raw, notes: { 128: 'kick' } })).toThrow('invalid MIDI note')
  })
})

describe('HitMapper', () => {
  it('drops a softer repeat inside the window', () => {
    const mapper = new HitMapper(profile)
    expect(mapper.map(hitAt(0, 46, 40)).type).toBe('hit')
    expect(mapper.map(hitAt(43, 46, 12))).toEqual({ type: 'double-trigger', piece: 'hihat-open' })
  })
  it('keeps fast even strokes, and a soft stroke before a loud one', () => {
    const mapper = new HitMapper(profile)
    const strokes = [hitAt(0, 38, 90), hitAt(50, 38, 85), hitAt(300, 38, 25), hitAt(330, 38, 100)]
    expect(strokes.map((m) => mapper.map(m).type)).toEqual(['hit', 'hit', 'hit', 'hit'])
  })
  it('keeps two different pieces hit together', () => {
    const mapper = new HitMapper(profile)
    expect(mapper.map(hitAt(0, 36, 120)).type).toBe('hit')
    expect(mapper.map(hitAt(1, 42, 20)).type).toBe('hit')
  })
  it('reports unmapped notes and ignores note off', () => {
    const mapper = new HitMapper(profile)
    expect(mapper.map(hitAt(0, 99, 50))).toEqual({ type: 'unmapped' })
    expect(mapper.map(hitAt(0, 38, 0))).toEqual({ type: 'not-a-hit' })
  })
})

describe('real TDX-15S recording', () => {
  const mapper = new HitMapper(profile)
  const results = recording.events.map((e) => ({
    label: e.piece,
    result: mapper.map({ timeMs: e.t, bytes: e.bytes }),
  }))
  // The module has no separate note for these.
  const sameAs: Record<string, string> = { 'hihat-half-open': 'hihat-open', 'ride-bell': 'ride' }

  it('maps every hit and drops the 6 double triggers', () => {
    const count = (type: string) => results.filter((r) => r.result.type === type).length
    expect(count('unmapped')).toBe(0)
    expect(count('double-trigger')).toBe(6)
    expect(count('hit')).toBe(136)
  })

  it('names the piece that was being recorded', () => {
    const mismatches = results.flatMap(({ label, result }) => {
      if (result.type !== 'hit' || result.hit.piece === (sameAs[label] ?? label)) return []
      return [`${label}: ${result.hit.piece}`]
    })
    // Closing the hi-hat to get into position sends a pedal note,
    // and one crash was hit before its button was selected.
    expect(mismatches).toEqual([
      'hihat-closed: hihat-pedal',
      'hihat-half-open: hihat-pedal',
      'hihat-open: crash-1',
    ])
  })
})
