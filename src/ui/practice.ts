import { calibrate } from '../core/calibration'
import { DEFAULT_OPTIONS, Evaluator, type NoteJudgement } from '../core/evaluator'
import { BEATS_PER_BAR, createRockBeat } from '../core/groove'
import { Score } from '../core/score'
import { median } from '../core/stats'
import type { PracticeSession, SessionHit, SessionNote } from '../core/session'
import type { ExpectedNote, Hit } from '../core/types'
import { currentOutputName, readCalibration, saveCalibration } from '../transport/calibration-store'
import { Transport } from '../transport/transport'
import { getElement } from './dom'
import { LaneView } from './lane-view'
import { createScoreView } from './score-view'
import { readStored, store } from '../storage'

const PRACTICE_BPM = 80
const PRACTICE_BARS = 20
const CALIBRATION_BPM = 100
const CALIBRATION_BEATS = 16
/** Best accuracy per song. */
const RECORDS_KEY = 'records'
const SONG = { id: 'rock-beat-80', title: 'Rock básico' }

interface Session {
  mode: 'practice' | 'calibration'
  transport: Transport
  endMs: number
  evaluator: Evaluator
  score: Score
  /** Null when this output was never calibrated. */
  offsetMs: number | null
  calibrationHits: number[]
  startedAt: Date
  moduleName: string
  outputName: string
  hits: SessionHit[]
  /** Judgement of each note, by note id. */
  results: Map<number, NoteJudgement>
}

function toSessionNote(note: ExpectedNote, judgement: NoteJudgement | undefined): SessionNote {
  const played = judgement && judgement.type !== 'missed' ? judgement : null
  return {
    noteId: note.id,
    piece: note.piece,
    timeMs: note.timeMs,
    result: played?.type ?? 'missed',
    deltaMs: played?.deltaMs ?? null,
    wrongArticulation: played?.wrongArticulation ?? false,
  }
}

export function createPractice() {
  const startButton = getElement<HTMLButtonElement>('start')
  const stopButton = getElement<HTMLButtonElement>('stop')
  const againButton = getElement<HTMLButtonElement>('again')
  const calibrateButton = getElement<HTMLButtonElement>('calibrate')
  const calibrationEl = getElement('calibration')
  const calibrationCountEl = getElement('calibration-count')
  const messageEl = getElement('practice-message')
  const latencyEl = getElement('latency')
  const progressEl = getElement('progress')
  const overlay = getElement('overlay')
  const cards = {
    intro: getElement('intro-card'),
    calibration: getElement('calibration-card'),
    result: getElement('result-card'),
  }
  const view = new LaneView(getElement<HTMLCanvasElement>('lanes'))
  const scoreView = createScoreView()
  const songNotes = createRockBeat(PRACTICE_BPM, PRACTICE_BARS)

  let session: Session | null = null
  let starting = false
  /** Null when no module with a profile is connected. */
  let moduleName: string | null = null
  let outputName = 'default'
  /** Arrival times of hits judged since the last draw. */
  let pendingHits: number[] = []
  /** Arrival times of hits already drawn, waiting for the frame to be shown. */
  let awaitingFrame: number[] = []
  let latencies: number[] = []

  function updateButtons(): void {
    const idle = !session && !starting
    startButton.disabled = againButton.disabled = !idle || moduleName === null
    calibrateButton.disabled = !idle || moduleName === null
    calibrateButton.hidden = session !== null
    stopButton.hidden = session === null
  }

  /** Covers the lanes with one card, or with none while playing. */
  function showCard(name: keyof typeof cards | null): void {
    overlay.hidden = name === null
    for (const [key, card] of Object.entries(cards)) card.hidden = key !== name
  }

  function readRecord(): number | null {
    return readStored<Record<string, number>>(RECORDS_KEY, {})[SONG.id] ?? null
  }

  async function refreshCalibration(): Promise<void> {
    outputName = await currentOutputName()
    const offsetMs = readCalibration(outputName)
    calibrationEl.textContent =
      offsetMs === null ? 'Calibre antes de tocar' : 'Calibrado para esta saída de áudio'
  }

  async function start(mode: Session['mode']): Promise<void> {
    starting = true
    updateButtons()
    try {
      await refreshCalibration()
      const practicing = mode === 'practice'
      const bpm = practicing ? PRACTICE_BPM : CALIBRATION_BPM
      const beats = practicing ? PRACTICE_BARS * BEATS_PER_BAR : CALIBRATION_BEATS
      const beatMs = 60_000 / bpm
      const notes = practicing ? songNotes : []
      const transport = await Transport.start({
        bpm,
        beats,
        beatsPerBar: BEATS_PER_BAR,
        countInBeats: BEATS_PER_BAR,
      })
      session = {
        mode,
        transport,
        endMs: beats * beatMs,
        evaluator: new Evaluator(notes),
        score: new Score(),
        offsetMs: practicing ? readCalibration(outputName) : null,
        calibrationHits: [],
        startedAt: new Date(),
        moduleName: moduleName ?? '',
        outputName,
        hits: [],
        results: new Map(),
      }
      view.load(notes, beatMs, BEATS_PER_BAR)
      pendingHits = []
      awaitingFrame = []
      latencies = []
      latencyEl.textContent = '–'
      scoreView.update(session.score)
      calibrationCountEl.textContent = `0 de ${CALIBRATION_BEATS}`
      showCard(practicing ? null : 'calibration')
      requestAnimationFrame(frame)
    } catch (error) {
      showCard('intro')
      messageEl.textContent = `Não foi possível iniciar o áudio. Confira a saída de som do Windows. Detalhe: ${String(error)}`
    } finally {
      starting = false
      updateButtons()
    }
  }

  function stopSession(): void {
    session?.transport.stop()
    session = null
    progressEl.style.transform = ''
    updateButtons()
  }

  function end(message: string): void {
    stopSession()
    view.load(songNotes, 60_000 / PRACTICE_BPM, BEATS_PER_BAR)
    view.draw(0)
    messageEl.textContent = message
    showCard('intro')
  }

  /** The local record covers for the database when it is off, and the other way around. */
  async function refreshHistory(): Promise<void> {
    const result = await window.drumTrainer.loadHistory(SONG.id)
    scoreView.showHistory(result)
    const records = [readRecord(), result.history?.bestAccuracy ?? null].filter((r) => r !== null)
    scoreView.showRecord(records.length > 0 ? Math.max(...records) : null)
  }

  async function saveSession(finished: Session): Promise<void> {
    const { score, offsetMs, startedAt, hits, results } = finished
    const session: PracticeSession = {
      song: SONG,
      startedAt: startedAt.toISOString(),
      moduleName: finished.moduleName,
      outputName: finished.outputName,
      calibrationMs: offsetMs,
      bpm: PRACTICE_BPM,
      goodMs: DEFAULT_OPTIONS.goodMs,
      windowMs: DEFAULT_OPTIONS.windowMs,
      accuracy: score.accuracy,
      bestStreak: score.bestStreak,
      hits,
      notes: songNotes.map((note) => toSessionNote(note, results.get(note.id))),
    }
    scoreView.showSaved(null)
    try {
      scoreView.showSaved(await window.drumTrainer.saveSession(session))
      await refreshHistory()
    } catch (error) {
      scoreView.showSaveError(String(error))
    }
  }

  function finishPractice(finished: Session): void {
    const { score } = finished
    stopSession()
    const record = readRecord()
    const newRecord = score.counts.good > 0 && (record === null || score.accuracy > record)
    if (newRecord) {
      const records = readStored<Record<string, number>>(RECORDS_KEY, {})
      store(RECORDS_KEY, { ...records, [SONG.id]: score.accuracy })
      scoreView.showRecord(score.accuracy)
    }
    // Beating nothing is not a record worth announcing.
    scoreView.showResult(score, newRecord && record !== null)
    showCard('result')
    againButton.focus()
    void saveSession(finished)
  }

  function finishCalibration({ calibrationHits }: Session): void {
    const beatMs = 60_000 / CALIBRATION_BPM
    const beatTimes = Array.from({ length: CALIBRATION_BEATS }, (_, i) => i * beatMs)
    const result = calibrate(calibrationHits, beatTimes)
    if (!result.ok) {
      end(
        result.reason === 'too-few-hits'
          ? 'Calibração não salva: faltaram batidas. Bata uma vez em cada clique e tente de novo.'
          : 'Calibração não salva: as batidas variaram muito. Tente de novo, acompanhando o clique.',
      )
      return
    }
    saveCalibration(outputName, result.offsetMs)
    void refreshCalibration()
    end('Calibração salva. Agora é só tocar!')
  }

  function frame(frameMs: number): void {
    // What was drawn in the previous frame reached the screen by the start of this one.
    if (awaitingFrame.length > 0) {
      latencies.push(...awaitingFrame.map((arrivedMs) => frameMs - arrivedMs))
      awaitingFrame = []
      latencyEl.textContent = `${median(latencies)!.toFixed(0)} ms`
    }
    if (!session) return

    const heardMs = session.transport.songMsAt(performance.now())
    if (heardMs !== null) {
      const songMs = heardMs - (session.offsetMs ?? 0)
      const missed = session.evaluator.advance(songMs)
      for (const judgement of missed) {
        session.score.add(judgement)
        session.results.set(judgement.noteId, judgement)
        view.showMiss(judgement.noteId, songMs)
      }
      if (missed.length > 0) scoreView.update(session.score)
      view.draw(songMs)
      const progress = Math.min(1, Math.max(0, songMs / session.endMs))
      progressEl.style.transform = `scaleX(${progress})`
      awaitingFrame = pendingHits
      pendingHits = []

      const { windowMs, graceMs } = DEFAULT_OPTIONS
      if (songMs > session.endMs + windowMs + graceMs) {
        if (session.mode === 'practice') finishPractice(session)
        else finishCalibration(session)
      }
    }
    requestAnimationFrame(frame)
  }

  function handleHit(hit: Hit): void {
    if (!session) return
    const heardMs = session.transport.songMsAt(hit.timeMs)
    if (heardMs === null) return
    if (session.mode === 'calibration') {
      session.calibrationHits.push(heardMs)
      const count = session.calibrationHits.filter((time) => time > -300).length
      calibrationCountEl.textContent = `${Math.min(count, CALIBRATION_BEATS)} de ${CALIBRATION_BEATS}`
      return
    }

    const songHit = { ...hit, timeMs: heardMs - (session.offsetMs ?? 0) }
    const judgement = session.evaluator.hit(songHit)
    const { piece, velocity } = hit
    session.hits.push({ piece, timeMs: heardMs, velocity, result: judgement.type })
    if ('noteId' in judgement) session.results.set(judgement.noteId, judgement)
    session.score.add(judgement)
    view.showHit(songHit, judgement)
    scoreView.update(session.score)
    pendingHits.push(hit.timeMs)
  }

  startButton.addEventListener('click', () => void start('practice'))
  againButton.addEventListener('click', () => void start('practice'))
  calibrateButton.addEventListener('click', () => void start('calibration'))
  stopButton.addEventListener('click', () => end('Parado. Quer tentar de novo?'))
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (!session) void refreshCalibration()
  })

  void refreshCalibration()
  view.load(songNotes, 60_000 / PRACTICE_BPM, BEATS_PER_BAR)
  scoreView.update(new Score())
  scoreView.showRecord(readRecord())
  refreshHistory().catch((error: unknown) => console.error('Could not load the history', error))
  updateButtons()

  return {
    handleHit,
    /** Null when nothing with a profile is connected. A running session survives a dropped cable. */
    setModule(name: string | null): void {
      moduleName = name
      updateButtons()
    },
    stop(): void {
      if (session) end('Parado. Quer tentar de novo?')
    },
  }
}
