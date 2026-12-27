import { describe, expect, it } from 'vitest'
import { levelOf, nextLevel, toPercent } from '../src/core/levels'
import { Score } from '../src/core/score'

const good = { type: 'good', noteId: 1, deltaMs: 0, wrongArticulation: false } as const

describe('Score', () => {
  it('counts extra hits against the accuracy', () => {
    const score = new Score()
    for (let i = 0; i < 8; i++) score.add(good)
    score.add({ type: 'missed', noteId: 2 })
    score.add({ type: 'extra' })
    expect(score.accuracy).toBeCloseTo(0.8)
  })
  it('tracks the best streak and ignores what is not judged', () => {
    const score = new Score()
    score.add(good)
    score.add(good)
    score.add({ type: 'ignored' })
    score.add(good)
    score.add({ ...good, type: 'late', deltaMs: 60 })
    score.add(good)
    expect([score.streak, score.bestStreak]).toEqual([1, 3])
  })
  it('starts at zero', () => {
    expect(new Score().accuracy).toBe(0)
    expect(new Score().medianDeltaMs).toBeNull()
  })
})

describe('levels', () => {
  it.each([
    [0, 'beginner'],
    [0.4999, 'beginner'],
    [0.5, 'amateur'],
    [0.7, 'intermediate'],
    [0.85, 'advanced'],
    [0.9499, 'advanced'],
    [0.95, 'professional'],
    [1, 'professional'],
  ])('rates %f as %s', (accuracy, id) => {
    expect(levelOf(accuracy).id).toBe(id)
  })
  it('knows the next level, if any', () => {
    expect(nextLevel(levelOf(0.6))?.id).toBe('intermediate')
    expect(nextLevel(levelOf(1))).toBeNull()
  })
  it('never rounds up into a level that was not reached', () => {
    expect(toPercent(0.9499)).toBe(94)
    expect(toPercent(0.29)).toBe(29)
    expect(toPercent(1)).toBe(100)
  })
})
