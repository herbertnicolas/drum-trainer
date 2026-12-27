import { describe, expect, it } from 'vitest'
import { calibrate } from '../src/core/calibration'
import { ClockSync } from '../src/core/clock-sync'
import { median, percentile } from '../src/core/stats'

const beats = Array.from({ length: 16 }, (_, i) => i * 600)
/** Deterministic noise between -1 and 1. */
const noise = (i: number) => Math.sin(i * 12.9898)

describe('stats', () => {
  it('computes median and percentiles', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 4])).toBe(2.5)
    expect(percentile([0, 10], 0.95)).toBeCloseTo(9.5)
  })
})

describe('calibrate', () => {
  it('finds the offset of a steady player', () => {
    const result = calibrate(beats.map((b, i) => b + 35 + noise(i) * 10), beats)
    expect(result.ok && Math.abs(result.offsetMs - 35) < 5).toBe(true)
  })
  it('handles hits before the click, double hits and a few misses', () => {
    const hits = beats.slice(3).flatMap((b) => [b - 20, b + 200])
    expect(calibrate(hits, beats)).toMatchObject({ ok: true, offsetMs: -20 })
  })
  it('refuses too few or scattered hits', () => {
    expect(calibrate([], beats)).toEqual({ ok: false, reason: 'too-few-hits' })
    expect(calibrate(beats.slice(0, 8), beats)).toEqual({ ok: false, reason: 'too-few-hits' })
    const scattered = beats.map((b, i) => b + (i % 2 ? 120 : -120))
    expect(calibrate(scattered, beats)).toEqual({ ok: false, reason: 'unsteady' })
  })
})

describe('ClockSync', () => {
  it('has no answer before the first reading', () => {
    expect(new ClockSync().toAudioMs(0)).toBeNull()
  })
  it('stays within 5 ms over 10 minutes with drifting, jittery clocks', () => {
    const sync = new ClockSync()
    const drift = 1 + 100e-6
    let worst = 0
    for (let i = 0; i < 10 * 60 * 40; i++) {
      const now = i * 25
      sync.addReading(now * drift + 5000 + noise(i) * 8, now)
      if (i > 80) worst = Math.max(worst, Math.abs(sync.toAudioMs(now)! - (now * drift + 5000)))
    }
    expect(worst).toBeLessThan(5)
  })
})
