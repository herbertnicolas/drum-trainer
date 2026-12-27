import { calibrate } from '../core/calibration'
import { Evaluator, DEFAULT_OPTIONS } from '../core/evaluator'
import { BEATS_PER_BAR, createRockBeat } from '../core/groove'
import { Score } from '../core/score'
import { median, percentile } from '../core/stats'
import type { Hit } from '../core/types'
import { currentOutputName, readCalibration, saveCalibration } from '../transport/calibration-store'
import { Transport } from '../transport/transport'
import { getElement } from './dom'
import { LaneView } from './lane-view'

const PRACTICE_BPM = 80
const PRACTICE_BARS = 20
const CALIBRATION_BPM = 100
const CALIBRATION_BEATS = 16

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

const signed = (value: number): string => {
  const rounded = Math.round(value)
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded)} ms`
}

export function createPractice() {
  const startButton = getElement<HTMLButtonElement>('start')
  const calibrateButton = getElement<HTMLButtonElement>('calibrate')
  const calibrationEl = getElement('calibration')
  const messageEl = getElement('practice-message')
  const latencyEl = getElement('latency')
  const countEls = {
    good: getElement('count-good'),
    early: getElement('count-early'),
    late: getElement('count-late'),
    missed: getElement('count-missed'),
    extra: getElement('count-extra'),
  }
  const medianEl = getElement('median-delta')
  const view = new LaneView(getElement<HTMLCanvasElement>('lanes'))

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
    startButton.textContent = session?.mode === 'practice' ? 'Parar' : 'Começar'
    calibrateButton.textContent = session?.mode === 'calibration' ? 'Cancelar' : 'Calibrar'
    startButton.disabled = starting || (session ? session.mode !== 'practice' : !ready)
    calibrateButton.disabled = starting || (session ? session.mode !== 'calibration' : !ready)
  }

  async function refreshCalibration(): Promise<void> {
    outputName = await currentOutputName()
    const offsetMs = readCalibration(outputName)
    calibrationEl.textContent =
      offsetMs === null
        ? 'Sem calibração: calibre antes de tocar'
        : `Calibração desta saída de áudio: ${signed(offsetMs)}`
  }

  function showScore(score: Score): void {
    for (const [type, element] of Object.entries(countEls)) {
      element.textContent = String(score.counts[type as keyof typeof countEls])
    }
    const delta = score.medianDeltaMs
    medianEl.textContent = delta === null ? '–' : signed(delta)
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
      const notes = practicing ? createRockBeat(PRACTICE_BPM, PRACTICE_BARS) : []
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
      showScore(session.score)
      messageEl.textContent = practicing
        ? 'Espere a contagem de 4 e toque junto com o clique.'
        : 'Espere a contagem de 4 e bata na caixa junto com cada clique, 16 vezes.'
      requestAnimationFrame(frame)
    } catch (error) {
      messageEl.textContent = `Não foi possível iniciar o áudio. Confira a saída de som do Windows. Detalhe: ${String(error)}`
    } finally {
      starting = false
      updateButtons()
    }
  }

  function end(message: string): void {
    session?.transport.stop()
    session = null
    messageEl.textContent = message
    updateButtons()
  }

  function finishPractice({ score, offsetMs }: Session): void {
    const accuracy = Math.round(score.accuracy * 100)
    const warning = score.wrongArticulation
      ? ` Em ${score.wrongArticulation}, o chimbal estava aberto ou a caixa foi no aro.`
      : ''
    const noCalibration = offsetMs === null ? ' Calibre para um resultado mais justo.' : ''
    end(`Fim: ${accuracy}% das notas certas.${warning}${noCalibration}`)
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
    end(`Calibrado: ${signed(result.offsetMs)}. Agora clique em Começar.`)
  }

  function frame(frameMs: number): void {
    // What was drawn in the previous frame reached the screen by the start of this one.
    if (awaitingFrame.length > 0) {
      latencies.push(...awaitingFrame.map((arrivedMs) => frameMs - arrivedMs))
      awaitingFrame = []
      const middle = median(latencies)!
      const p95 = percentile(latencies, 0.95)!
      latencyEl.textContent = `${middle.toFixed(0)} ms (p95: ${p95.toFixed(0)} ms)`
    }
    if (!session) return

    const heardMs = session.transport.songMsAt(performance.now())
    if (heardMs !== null) {
      const songMs = heardMs - (session.offsetMs ?? 0)
      const missed = session.evaluator.advance(songMs)
      for (const judgement of missed) {
        session.score.add(judgement)
        view.showJudgement(judgement)
      }
      if (missed.length > 0) showScore(session.score)
      view.draw(songMs)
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
    if (session.mode === 'calibration') session.calibrationHits.push(heardMs)

    const songHit = { ...hit, timeMs: heardMs - (session.offsetMs ?? 0) }
    const judgement = session.evaluator.hit(songHit)
    session.score.add(judgement)
    view.showHit(songHit, judgement)
    if (session.mode === 'practice') showScore(session.score)
    pendingHits.push(hit.timeMs)
  }

  startButton.addEventListener('click', () => {
    if (session) end('Parado.')
    else void start('practice')
  })
  calibrateButton.addEventListener('click', () => {
    if (session) end('Calibração cancelada.')
    else void start('calibration')
  })
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (!session) void refreshCalibration()
  })

  void refreshCalibration()
  updateButtons()

  return {
    handleHit,
    /** Ready when the connected module has a profile. A running session survives a dropped cable. */
    setReady(value: boolean): void {
      ready = value
      updateButtons()
    },
    stop(): void {
      if (session) end('Parado.')
    },
  }
}
