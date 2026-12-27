import { calibrate } from '../core/calibration'
import { Evaluator, DEFAULT_OPTIONS } from '../core/evaluator'
import { BEATS_PER_BAR, createRockBeat } from '../core/groove'
import { Score } from '../core/score'
import { median } from '../core/stats'
import type { Hit } from '../core/types'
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
const SONG_ID = 'rock-beat-80'

interface Session {
  mode: 'practice' | 'calibration'
  transport: Transport
  endMs: number
  evaluator: Evaluator
  score: Score
  /** Null when this output was never calibrated. */
  offsetMs: number | null
  calibrationHits: number[]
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
  let ready = false
  let outputName = 'default'
  /** Arrival times of hits judged since the last draw. */
  let pendingHits: number[] = []
  /** Arrival times of hits already drawn, waiting for the frame to be shown. */
  let awaitingFrame: number[] = []
  let latencies: number[] = []

  function updateButtons(): void {
    const idle = !session && !starting
    startButton.disabled = againButton.disabled = !idle || !ready
    calibrateButton.disabled = !idle || !ready
    calibrateButton.hidden = session !== null
    stopButton.hidden = session === null
  }

  /** Covers the lanes with one card, or with none while playing. */
  function showCard(name: keyof typeof cards | null): void {
    overlay.hidden = name === null
    for (const [key, card] of Object.entries(cards)) card.hidden = key !== name
  }

  function readRecord(): number | null {
    return readStored<Record<string, number>>(RECORDS_KEY, {})[SONG_ID] ?? null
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

  function finishPractice({ score }: Session): void {
    stopSession()
    const record = readRecord()
    const newRecord = score.counts.good > 0 && (record === null || score.accuracy > record)
    if (newRecord) {
      const records = readStored<Record<string, number>>(RECORDS_KEY, {})
      store(RECORDS_KEY, { ...records, [SONG_ID]: score.accuracy })
      scoreView.showRecord(score.accuracy)
    }
    // Beating nothing is not a record worth announcing.
    scoreView.showResult(score, newRecord && record !== null)
    showCard('result')
    againButton.focus()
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
  updateButtons()

  return {
    handleHit,
    /** Ready when the connected module has a profile. A running session survives a dropped cable. */
    setReady(value: boolean): void {
      ready = value
      updateButtons()
    },
    stop(): void {
      if (session) end('Parado. Quer tentar de novo?')
    },
  }
}
