import type { HitJudgement, NoteJudgement } from '../core/evaluator'
import { LANE_ORDER, laneOf, type LaneId } from '../core/lanes'
import type { ExpectedNote, Hit } from '../core/types'

/** Hues stay clear of green, yellow and red, which mean right, off and missed. */
const LANES: Record<LaneId, { label: string; color: string }> = {
  hihat: { label: 'Chimbal', color: '#5cc8ff' },
  'crash-1': { label: 'Ataque 1', color: '#c792ff' },
  snare: { label: 'Caixa', color: '#ff8ad1' },
  kick: { label: 'Bumbo', color: '#9d8cff' },
  'tom-1': { label: 'Tom 1', color: '#6fa8ff' },
  'tom-2': { label: 'Tom 2', color: '#5cc8ff' },
  'floor-tom': { label: 'Surdo', color: '#ff8ad1' },
  ride: { label: 'Condução', color: '#c792ff' },
  'crash-2': { label: 'Ataque 2', color: '#9d8cff' },
  'hihat-pedal': { label: 'Pedal', color: '#6fa8ff' },
}

const FEEDBACK = {
  good: { text: 'Boa!', color: '#4fd68b' },
  early: { text: 'Cedo', color: '#f7dc5e' },
  late: { text: 'Tarde', color: '#f7dc5e' },
  missed: { text: 'Perdeu', color: '#ff7a7a' },
  extra: { text: 'Extra', color: '#ff7a7a' },
  ignored: { text: '', color: '#a6abc2' },
} as const

const TEXT = '#f0f1f7'
const VISIBLE_MS = 2200
const HIT_LINE = 0.82
const BURST_MS = 420
const NOTE_HEIGHT = 20
const PAD_HEIGHT = 34
const FONT = "'Segoe UI', system-ui, sans-serif"

interface Burst {
  songMs: number
  type: keyof typeof FEEDBACK
}

/** Notes fall down one lane per piece and must be hit when they reach the line. */
export class LaneView {
  private readonly context: CanvasRenderingContext2D
  private lanes: LaneId[] = []
  private notes: readonly ExpectedNote[] = []
  private beatMs = 0
  private beatsPerBar = 4
  private judgements = new Map<number, NoteJudgement['type']>()
  private bursts = new Map<LaneId, Burst>()
  private lastSongMs = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d', { alpha: false })!
    // Resizing clears the canvas, and nothing else redraws it between sessions.
    new ResizeObserver(() => this.draw(this.lastSongMs)).observe(canvas)
  }

  load(notes: readonly ExpectedNote[], beatMs: number, beatsPerBar: number): void {
    const used = new Set(notes.map((n) => laneOf(n.piece)))
    this.lanes = LANE_ORDER.filter((lane) => used.has(lane))
    this.notes = notes
    this.beatMs = beatMs
    this.beatsPerBar = beatsPerBar
    this.judgements.clear()
    this.bursts.clear()
  }

  showMiss(noteId: number, songMs: number): void {
    this.judgements.set(noteId, 'missed')
    const note = this.notes.find((n) => n.id === noteId)
    if (note) this.bursts.set(laneOf(note.piece), { songMs, type: 'missed' })
  }

  showHit(hit: Hit, judgement: HitJudgement): void {
    if ('noteId' in judgement) this.judgements.set(judgement.noteId, judgement.type)
    this.bursts.set(laneOf(hit.piece), { songMs: hit.timeMs, type: judgement.type })
  }

  draw(songMs: number): void {
    this.lastSongMs = songMs
    const { width, height, scale } = this.fitToScreen()
    const c = this.context
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.fillStyle = '#151622'
    c.fillRect(0, 0, width, height)
    if (this.lanes.length === 0) return

    const laneWidth = Math.min(190, width / this.lanes.length)
    const left = (width - laneWidth * this.lanes.length) / 2
    const right = left + laneWidth * this.lanes.length
    const lineY = height * HIT_LINE
    const pxPerMs = lineY / VISIBLE_MS
    const yOf = (timeMs: number) => lineY - (timeMs - songMs) * pxPerMs
    const laneX = (lane: LaneId) => left + this.lanes.indexOf(lane) * laneWidth

    for (const lane of this.lanes) this.drawLane(lane, laneX(lane), laneWidth, height, lineY)

    const fromMs = songMs - (height - lineY) / pxPerMs
    const toMs = songMs + VISIBLE_MS
    for (let beat = Math.max(0, Math.ceil(fromMs / this.beatMs)); beat * this.beatMs <= toMs; beat++) {
      c.fillStyle = beat % this.beatsPerBar === 0 ? 'rgb(255 255 255 / 0.28)' : 'rgb(255 255 255 / 0.09)'
      c.fillRect(left, yOf(beat * this.beatMs) - 1, right - left, 2)
    }

    for (const lane of this.lanes) this.drawPad(lane, songMs, laneX(lane), laneWidth, lineY)

    for (const note of this.notes) {
      if (note.timeMs < fromMs - 50 || note.timeMs > toMs + 50) continue
      this.drawNote(note, laneX(laneOf(note.piece)), laneWidth, yOf(note.timeMs))
    }
    for (const lane of this.lanes) this.drawBurst(lane, songMs, laneX(lane), laneWidth, lineY)
    if (songMs < 0) this.drawCountIn(songMs, width, height)
  }

  private drawLane(lane: LaneId, x: number, laneWidth: number, height: number, lineY: number): void {
    const c = this.context
    const { color, label } = LANES[lane]
    const fill = c.createLinearGradient(0, 0, 0, lineY)
    fill.addColorStop(0, `${color}05`)
    fill.addColorStop(1, `${color}30`)
    c.fillStyle = fill
    c.fillRect(x + 3, 0, laneWidth - 6, height)
    c.fillStyle = color
    c.font = `600 15px ${FONT}`
    c.textAlign = 'center'
    c.fillText(label, x + laneWidth / 2, height - 16)
  }

  /** The target lights up while the lane is being hit. */
  private drawPad(lane: LaneId, songMs: number, x: number, laneWidth: number, y: number): void {
    const c = this.context
    const { color } = LANES[lane]
    c.beginPath()
    c.roundRect(x + 10, y - PAD_HEIGHT / 2, laneWidth - 20, PAD_HEIGHT, PAD_HEIGHT / 2)
    c.fillStyle = '#151622'
    c.fill()
    const burst = this.bursts.get(lane)
    if (burst && burst.type !== 'missed') {
      const glow = 1 - (songMs - burst.songMs) / BURST_MS
      if (glow > 0) {
        c.globalAlpha = Math.min(1, glow)
        c.fillStyle = FEEDBACK[burst.type].color
        c.fill()
        c.globalAlpha = 1
      }
    }
    c.strokeStyle = color
    c.lineWidth = 3
    c.stroke()
  }

  private drawNote(note: ExpectedNote, x: number, laneWidth: number, y: number): void {
    const type = this.judgements.get(note.id)
    // A played note vanishes into the burst.
    if (type && type !== 'missed') return
    const c = this.context
    const { color } = LANES[laneOf(note.piece)]
    c.globalAlpha = type === 'missed' ? 0.35 : 1
    c.beginPath()
    c.roundRect(x + 18, y - NOTE_HEIGHT / 2, laneWidth - 36, NOTE_HEIGHT, NOTE_HEIGHT / 2)
    // An open hi-hat is drawn hollow, like the open circle in drum notation.
    if (note.piece === 'hihat-open' || note.piece === 'hihat-half-open') {
      c.strokeStyle = color
      c.lineWidth = 4
      c.stroke()
    } else {
      c.fillStyle = type === 'missed' ? FEEDBACK.missed.color : color
      c.fill()
      c.beginPath()
      c.roundRect(x + 26, y - NOTE_HEIGHT / 2 + 3, laneWidth - 52, 5, 2.5)
      c.fillStyle = 'rgb(255 255 255 / 0.45)'
      c.fill()
    }
    c.globalAlpha = 1
  }

  /** A ring that opens from the target and the word for what happened, floating up. */
  private drawBurst(lane: LaneId, songMs: number, x: number, laneWidth: number, y: number): void {
    const burst = this.bursts.get(lane)
    if (!burst) return
    const progress = Math.max(0, songMs - burst.songMs) / BURST_MS
    if (progress >= 1) return
    const c = this.context
    const { text, color } = FEEDBACK[burst.type]
    c.globalAlpha = 1 - progress ** 2
    if (burst.type === 'good') {
      const grow = 12 * progress
      c.beginPath()
      c.roundRect(
        x + 10 - grow,
        y - PAD_HEIGHT / 2 - grow,
        laneWidth - 20 + 2 * grow,
        PAD_HEIGHT + 2 * grow,
        PAD_HEIGHT / 2 + grow,
      )
      c.strokeStyle = color
      c.lineWidth = 4 * (1 - progress) + 1
      c.stroke()
    }
    c.font = `800 22px ${FONT}`
    c.textAlign = 'center'
    c.lineWidth = 5
    c.strokeStyle = '#151622'
    c.strokeText(text, x + laneWidth / 2, y - 34 - 16 * progress)
    c.fillStyle = color
    c.fillText(text, x + laneWidth / 2, y - 34 - 16 * progress)
    c.globalAlpha = 1
  }

  private drawCountIn(songMs: number, width: number, height: number): void {
    const beatsLeft = -songMs / this.beatMs
    if (beatsLeft > this.beatsPerBar) return
    const c = this.context
    /** From 1 right on the beat to 0 just before the next. */
    const pulse = beatsLeft - Math.ceil(beatsLeft) + 1
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.globalAlpha = 0.35 + 0.65 * pulse
    c.fillStyle = TEXT
    c.font = `800 ${Math.round(100 + 50 * pulse)}px ${FONT}`
    c.fillText(String(this.beatsPerBar - Math.ceil(beatsLeft) + 1), width / 2, height * 0.38)
    c.textBaseline = 'alphabetic'
    c.globalAlpha = 1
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
