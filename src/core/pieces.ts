export const PIECE_IDS = [
  'kick',
  'snare',
  'snare-rim',
  'tom-1',
  'tom-2',
  'floor-tom',
  'hihat-closed',
  'hihat-half-open',
  'hihat-open',
  'hihat-pedal',
  'crash-1',
  'crash-2',
  'ride',
  'ride-bell',
] as const

export type PieceId = (typeof PIECE_IDS)[number]

export const isPieceId = (value: unknown): value is PieceId =>
  (PIECE_IDS as readonly unknown[]).includes(value)
