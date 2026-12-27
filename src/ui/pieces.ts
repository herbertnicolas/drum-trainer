import type { PieceId } from '../core/pieces'

/** Guided recording script. The id goes into the JSON; the label is shown on screen. */
export const PIECES = [
  { id: 'kick', label: 'Bumbo' },
  { id: 'snare', label: 'Caixa' },
  { id: 'snare-rim', label: 'Caixa (aro)' },
  { id: 'tom-1', label: 'Tom 1' },
  { id: 'tom-2', label: 'Tom 2' },
  { id: 'floor-tom', label: 'Surdo' },
  { id: 'hihat-closed', label: 'Chimbal fechado' },
  { id: 'hihat-half-open', label: 'Chimbal meio aberto' },
  { id: 'hihat-open', label: 'Chimbal aberto' },
  { id: 'hihat-pedal', label: 'Pedal do chimbal' },
  { id: 'crash-1', label: 'Ataque 1' },
  { id: 'crash-2', label: 'Ataque 2' },
  { id: 'ride', label: 'Condução' },
  { id: 'ride-bell', label: 'Condução (cúpula)' },
] as const satisfies readonly { id: PieceId; label: string }[]

export const PIECE_LABELS = Object.fromEntries(PIECES.map((p) => [p.id, p.label])) as Record<
  PieceId,
  string
>
