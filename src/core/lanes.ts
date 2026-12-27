import type { PieceId } from './pieces'

/** Pieces that share a lane match each other; playing the wrong one is a warning, not a miss. */
const LANE_BY_PIECE = {
  'hihat-closed': 'hihat',
  'hihat-half-open': 'hihat',
  'hihat-open': 'hihat',
  'crash-1': 'crash-1',
  snare: 'snare',
  'snare-rim': 'snare',
  kick: 'kick',
  'tom-1': 'tom-1',
  'tom-2': 'tom-2',
  'floor-tom': 'floor-tom',
  ride: 'ride',
  'ride-bell': 'ride',
  'crash-2': 'crash-2',
  'hihat-pedal': 'hihat-pedal',
} as const satisfies Record<PieceId, string>

export type LaneId = (typeof LANE_BY_PIECE)[PieceId]

/** Left to right on screen, roughly as the kit is laid out. */
export const LANE_ORDER = [...new Set(Object.values(LANE_BY_PIECE))] as readonly LaneId[]

export const laneOf = (piece: PieceId): LaneId => LANE_BY_PIECE[piece]

/** What a module can tell apart inside a lane: half-open sounds as open, the bell as the ride. */
function articulationOf(piece: PieceId): PieceId {
  if (piece === 'hihat-half-open') return 'hihat-open'
  if (piece === 'ride-bell') return 'ride'
  return piece
}

export const sameArticulation = (a: PieceId, b: PieceId): boolean =>
  articulationOf(a) === articulationOf(b)
