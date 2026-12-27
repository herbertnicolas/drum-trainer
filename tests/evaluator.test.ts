import { describe, expect, it } from 'vitest'
import { Evaluator } from '../src/core/evaluator'
import { createRockBeat } from '../src/core/groove'
import type { PieceId } from '../src/core/pieces'
import { Score } from '../src/core/score'
import type { ExpectedNote, Hit } from '../src/core/types'

const note = (id: number, piece: PieceId, timeMs: number): ExpectedNote => ({ id, piece, timeMs })
const hit = (piece: PieceId, timeMs: number): Hit => ({ piece, timeMs, velocity: 80 })

describe('Evaluator', () => {
  it.each([
    [0, 'good'],
    [-50, 'good'],
    [50, 'good'],
    [-51, 'early'],
    [-100, 'early'],
    [51, 'late'],
    [100, 'late'],
  ])('judges a hit %i ms away as %s', (deltaMs, type) => {
    const evaluator = new Evaluator([note(7, 'snare', 1000)])
    expect(evaluator.hit(hit('snare', 1000 + deltaMs))).toEqual({
      type,
      noteId: 7,
      deltaMs,
      wrongArticulation: false,
    })
  })

  it('reports a missed note once, after the window and the grace time', () => {
    const evaluator = new Evaluator([note(1, 'kick', 1000)])
    expect(evaluator.advance(1150)).toEqual([])
    expect(evaluator.advance(1151)).toEqual([{ type: 'missed', noteId: 1 }])
    expect(evaluator.advance(5000)).toEqual([])
  })

  it('does not report a played note as missed', () => {
    const evaluator = new Evaluator([note(1, 'kick', 1000)])
    evaluator.hit(hit('kick', 1010))
    expect(evaluator.advance(5000)).toEqual([])
  })

  it('counts a hit with no matching note as extra', () => {
    const evaluator = new Evaluator([note(1, 'kick', 0), note(2, 'kick', 1000)])
    expect(evaluator.hit(hit('kick', 500))).toEqual({ type: 'extra' })
  })

  it('uses each note only once', () => {
    const evaluator = new Evaluator([note(1, 'kick', 1000), note(2, 'kick', 2000)])
    expect(evaluator.hit(hit('kick', 990)).type).toBe('good')
    expect(evaluator.hit(hit('kick', 1030))).toEqual({ type: 'extra' })
  })

  it('turns a wrong piece into one extra and one miss', () => {
    const evaluator = new Evaluator([note(1, 'snare', 1000)])
    expect(evaluator.hit(hit('tom-1', 1000))).toEqual({ type: 'extra' })
    expect(evaluator.advance(2000)).toEqual([{ type: 'missed', noteId: 1 }])
  })

  it('judges simultaneous notes separately', () => {
    const evaluator = new Evaluator([note(1, 'kick', 1000), note(2, 'hihat-closed', 1000)])
    expect(evaluator.hit(hit('hihat-closed', 1005))).toMatchObject({ type: 'good', noteId: 2 })
    expect(evaluator.hit(hit('kick', 940))).toMatchObject({ type: 'early', noteId: 1 })
  })

  it('splits the window halfway between fast notes', () => {
    const roll = [0, 60, 120, 180].map((time, i) => note(i, 'snare', time))
    const evaluator = new Evaluator(roll)
    // The second stroke was skipped: the third must not be mistaken for it.
    const played = [5, 115, 190].map((time) => evaluator.hit(hit('snare', time)))
    expect(played).toMatchObject([{ noteId: 0 }, { noteId: 2 }, { noteId: 3 }])
    expect(evaluator.advance(1000)).toEqual([{ type: 'missed', noteId: 1 }])
  })

  it('warns about the hi-hat opening without failing the note', () => {
    const evaluator = new Evaluator([note(1, 'hihat-closed', 0), note(2, 'hihat-half-open', 500)])
    expect(evaluator.hit(hit('hihat-open', 0))).toMatchObject({ type: 'good', wrongArticulation: true })
    expect(evaluator.hit(hit('hihat-open', 500))).toMatchObject({ type: 'good', wrongArticulation: false })
  })

  it('ignores the pedal note of a closing hi-hat and hits outside the song', () => {
    const evaluator = new Evaluator([note(1, 'kick', 0), note(2, 'kick', 1000)])
    expect(evaluator.hit(hit('hihat-pedal', 500))).toEqual({ type: 'ignored' })
    expect(evaluator.hit(hit('snare', -600))).toEqual({ type: 'ignored' })
    expect(evaluator.hit(hit('snare', 1500))).toEqual({ type: 'ignored' })
  })

  it('still judges the pedal when the song asks for it', () => {
    const evaluator = new Evaluator([note(1, 'hihat-pedal', 0)])
    expect(evaluator.hit(hit('hihat-pedal', 10)).type).toBe('good')
  })
})

describe('a whole groove', () => {
  it('lays out the rock beat', () => {
    const notes = createRockBeat(80, 20)
    const count = (piece: PieceId) => notes.filter((n) => n.piece === piece).length
    expect([count('hihat-closed'), count('kick'), count('snare')]).toEqual([160, 40, 40])
    expect(notes.at(-1)!.timeMs).toBe(159 * 375)
    expect(notes.filter((n) => n.piece === 'snare').slice(0, 2).map((n) => n.timeMs)).toEqual([750, 2250])
  })

  it('scores a steady but late player', () => {
    const notes = createRockBeat(80, 2)
    const evaluator = new Evaluator(notes)
    const score = new Score()
    for (const n of notes) {
      for (const missed of evaluator.advance(n.timeMs)) score.add(missed)
      // Skips the snare.
      if (n.piece !== 'snare') score.add(evaluator.hit(hit(n.piece, n.timeMs + 20)))
    }
    for (const missed of evaluator.advance(Infinity)) score.add(missed)
    expect(score.counts).toEqual({ good: 20, early: 0, late: 0, missed: 4, extra: 0 })
    expect(score.accuracy).toBeCloseTo(20 / 24)
    expect(score.medianDeltaMs).toBe(20)
  })
})
