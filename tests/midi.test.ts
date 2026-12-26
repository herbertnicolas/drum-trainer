import { describe, expect, it } from 'vitest'
import { isNoise, parseMessage } from '../src/midi/message'
import { Recorder } from '../src/midi/recording'
import { SignalSummary } from '../src/midi/summary'

describe('parseMessage', () => {
  it('reads a hit', () => {
    expect(parseMessage([0x99, 38, 100])).toEqual({ type: 'note', channel: 10, note: 38, velocity: 100 })
  })
  it('treats zero velocity as note off', () => {
    expect(parseMessage([0x99, 38, 0])).toEqual({ type: 'note-off', channel: 10, note: 38 })
    expect(parseMessage([0x89, 38, 64])).toEqual({ type: 'note-off', channel: 10, note: 38 })
  })
  it('reads the hi-hat pedal and cymbal choke', () => {
    expect(parseMessage([0xb9, 4, 90])).toEqual({ type: 'control', channel: 10, controller: 4, value: 90 })
    expect(parseMessage([0xa9, 49, 127])).toEqual({ type: 'pressure', channel: 10, note: 49, value: 127 })
  })
  it('tells noise from signal', () => {
    expect([[0xfe], [0xf8], []].every(isNoise)).toBe(true)
    expect(isNoise([0x99, 38, 100])).toBe(false)
  })
})

describe('SignalSummary', () => {
  it('tracks hit count, velocity range and shortest interval, ignoring note off', () => {
    const summary = new SignalSummary()
    summary.add({ timeMs: 0, bytes: [0x99, 38, 40] })
    summary.add({ timeMs: 5, bytes: [0x89, 38, 0] })
    summary.add({ timeMs: 500, bytes: [0x99, 38, 120] })
    summary.add({ timeMs: 512, bytes: [0x99, 38, 80] })
    expect(summary.list()).toMatchObject([
      { number: 38, count: 3, min: 40, max: 120, last: 80, minIntervalMs: 12 },
    ])
  })
  it('keeps a note and a controller with the same number apart', () => {
    const summary = new SignalSummary()
    summary.add({ timeMs: 0, bytes: [0x99, 4, 40] })
    summary.add({ timeMs: 1, bytes: [0xb9, 4, 90] })
    expect(summary.list().map((s) => s.type)).toEqual(['note', 'control'])
  })
})

describe('Recorder', () => {
  it('stores raw bytes, relative time and the selected piece', () => {
    const startedAt = new Date('2026-01-02T03:04:05Z')
    const recorder = new Recorder('TDX-15S', 1000, startedAt)
    recorder.add({ timeMs: 1000.5, bytes: [0x99, 36, 90] })
    recorder.piece = 'snare'
    recorder.add({ timeMs: 1250.1234, bytes: [0x99, 38, 100] })
    expect(recorder.finish()).toEqual({
      version: 1,
      device: 'TDX-15S',
      startedAt: startedAt.toISOString(),
      events: [
        { t: 0.5, bytes: [0x99, 36, 90], piece: null },
        { t: 250.123, bytes: [0x99, 38, 100], piece: 'snare' },
      ],
    })
  })
})
