import type { HitJudgement, NoteJudgement } from '../core/evaluator'
import { LANE_ORDER, laneOf, type LaneId } from '../core/lanes'
import type { ExpectedNote, Hit } from '../core/types'

const LANE_LABELS: Record<LaneId, string> = {
  hihat: 'Chimbal',
  'crash-1': 'Ataque 1',
  snare: 'Caixa',
  kick: 'Bumbo',
  'tom-1': 'Tom 1',
  'tom-2': 'Tom 2',
  'floor-tom': 'Surdo',
  ride: 'Condução',
  'crash-2': 'Ataque 2',
  'hihat-pedal': 'Pedal',
}

const COLORS = {
  background: '#1d2128',
  lane: '#232832',
  beat: '#2d333f',
  bar: '#4a5364',
  text: '#eceef2',
  muted: '#a3abb9',
  pending: '#cdd3df',
  good: '#62c98d',
  early: '#6fb1f5',
  late: '#f2a541',
  missed: '#f27d72',
  extra: '#f27d72',
  ignored: '#a3abb9',
} as const

const VISIBLE_MS = 2200
const HIT_LINE = 0.8
const FLASH_MS = 450

interface Flash {
  songMs: number
  type: HitJudgement['type']
  text: string
}

const formatDelta = (deltaMs: number): string =>
  `${deltaMs > 0 ? '+' : deltaMs < 0 ? '−' : ''}${Math.abs(Math.round(deltaMs))}`

/** Notes fall down one lane per piece and must be hit when they reach the line. */
export class LaneView {
  private readonly context: CanvasRenderingContext2D
  private lanes: LaneId[] = []
  private notes: readonly ExpectedNote[] = []
  private beatMs = 0
  private beatsPerBar = 4
  private judgements = new Map<number, NoteJudgement>()
  private flashes = new Map<LaneId, Flash>()

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d', { alpha: false })!
  }

  load(notes: readonly ExpectedNote[], beatMs: number, beatsPerBar: number): void {
    const used = new Set(notes.map((n) => laneOf(n.piece)))
    this.lanes = LANE_ORDER.filter((lane) => used.has(lane))
    this.notes = notes
    this.beatMs = beatMs
    this.beatsPerBar = beatsPerBar
    this.judgements.clear()
    this.flashes.clear()
  }

  showJudgement(judgement: NoteJudgement): void {
    this.judgements.set(judgement.noteId, judgement)
  }

  showHit(hit: Hit, judgement: HitJudgement): void {
    if ('noteId' in judgement) this.showJudgement(judgement)
    const text =
      judgement.type === 'extra'
        ? 'extra'
        : 'deltaMs' in judgement
          ? `${formatDelta(judgement.deltaMs)} ms`
          : ''
    this.flashes.set(laneOf(hit.piece), { songMs: hit.timeMs, type: judgement.type, text })
  }

  draw(songMs: number): void {
    const { width, height, scale } = this.fitToScreen()
    const c = this.context
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.fillStyle = COLORS.background
    c.fillRect(0, 0, width, height)
    if (this.lanes.length === 0) return

    const laneWidth = Math.min(180, width / this.lanes.length)
    const left = (width - laneWidth * this.lanes.length) / 2
    const lineY = height * HIT_LINE
    const pxPerMs = lineY / VISIBLE_MS
    const yOf = (timeMs: number) => lineY - (timeMs - songMs) * pxPerMs
    const laneX = (index: number) => left + index * laneWidth
    const right = laneX(this.lanes.length)

    c.fillStyle = COLORS.lane
    this.lanes.forEach((_, i) => c.fillRect(laneX(i) + 2, 0, laneWidth - 4, height))

    const fromMs = songMs - (height - lineY) / pxPerMs
    const toMs = songMs + VISIBLE_MS
    for (let beat = Math.max(0, Math.ceil(fromMs / this.beatMs)); beat * this.beatMs <= toMs; beat++) {
      c.fillStyle = beat % this.beatsPerBar === 0 ? COLORS.bar : COLORS.beat
      c.fillRect(left, yOf(beat * this.beatMs) - 1, right - left, 2)
    }

    c.fillStyle = COLORS.text
    c.fillRect(left, lineY - 2, right - left, 4)

    for (const note of this.notes) {
      if (note.timeMs < fromMs - 50 || note.timeMs > toMs + 50) continue
      this.drawNote(note, laneX(this.lanes.indexOf(laneOf(note.piece))), laneWidth, yOf(note.timeMs))
    }

    c.textAlign = 'center'
    this.lanes.forEach((lane, i) => {
      const center = laneX(i) + laneWidth / 2
      c.fillStyle = COLORS.muted
      c.font = "14px 'Segoe UI', system-ui, sans-serif"
      c.fillText(LANE_LABELS[lane], center, height - 14)
      this.drawFlash(lane, songMs, laneX(i), laneWidth, lineY)
    })

    if (songMs < 0) this.drawCountIn(songMs, width, height)
  }

  private drawNote(note: ExpectedNote, x: number, laneWidth: number, y: number): void {
    const c = this.context
    const judgement = this.judgements.get(note.id)
    const color = judgement ? COLORS[judgement.type] : COLORS.pending
    c.beginPath()
    c.roundRect(x + laneWidth * 0.14, y - 8, laneWidth * 0.72, 16, 8)
    // An open hi-hat is drawn hollow, like the open circle in drum notation.
    if (note.piece === 'hihat-open' || note.piece === 'hihat-half-open') {
      c.strokeStyle = color
      c.lineWidth = 3
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill()
    }
    if (judgement?.type === 'missed') {
      // A mark besides the color, for anyone who cannot tell red from green.
      c.fillStyle = COLORS.background
      c.font = "bold 14px 'Segoe UI', system-ui, sans-serif"
      c.textAlign = 'center'
      c.fillText('×', x + laneWidth / 2, y + 5)
    }
  }

  private drawFlash(lane: LaneId, songMs: number, x: number, laneWidth: number, y: number): void {
    const flash = this.flashes.get(lane)
    if (!flash) return
    const age = songMs - flash.songMs
    if (age > FLASH_MS) return
    const c = this.context
    c.globalAlpha = 1 - Math.max(0, age) / FLASH_MS
    c.strokeStyle = COLORS[flash.type]
    c.lineWidth = 4
    c.strokeRect(x + 4, y - 16, laneWidth - 8, 32)
    c.fillStyle = COLORS[flash.type]
    c.font = "bold 18px 'Segoe UI', system-ui, sans-serif"
    c.fillText(flash.text, x + laneWidth / 2, y + 42)
    c.globalAlpha = 1
  }

  private drawCountIn(songMs: number, width: number, height: number): void {
    const beatsLeft = Math.ceil(-songMs / this.beatMs)
    if (beatsLeft > this.beatsPerBar) return
    const c = this.context
    c.fillStyle = COLORS.text
    c.font = "bold 96px 'Segoe UI', system-ui, sans-serif"
    c.fillText(String(this.beatsPerBar - beatsLeft + 1), width / 2, height * 0.4)
  }

  /** Matches the canvas resolution to its size, so it stays sharp on any screen. */
  private fitToScreen(): { width: number; height: number; scale: number } {
    const scale = window.devicePixelRatio
    const { clientWidth: width, clientHeight: height } = this.canvas
    const pixelWidth = Math.round(width * scale)
    const pixelHeight = Math.round(height * scale)
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth
      this.canvas.height = pixelHeight
    }
    return { width, height, scale }
  }
}
