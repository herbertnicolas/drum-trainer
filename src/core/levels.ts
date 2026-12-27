export const LEVELS = [
  { id: 'beginner', minAccuracy: 0 },
  { id: 'amateur', minAccuracy: 0.5 },
  { id: 'intermediate', minAccuracy: 0.7 },
  { id: 'advanced', minAccuracy: 0.85 },
  { id: 'professional', minAccuracy: 0.95 },
] as const

export type Level = (typeof LEVELS)[number]
export type LevelId = Level['id']

/** Whole percentage, rounded down so that 94.9% never shows as the 95% it did not reach. */
export const toPercent = (accuracy: number): number => Math.floor(accuracy * 100 + 1e-9)

export const levelOf = (accuracy: number): Level =>
  LEVELS.findLast((level) => accuracy >= level.minAccuracy) ?? LEVELS[0]

export const nextLevel = (level: Level): Level | null => LEVELS[LEVELS.indexOf(level) + 1] ?? null
