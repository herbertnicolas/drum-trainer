import { LEVELS, levelOf, nextLevel, toPercent, type LevelId } from '../core/levels'
import type { Score } from '../core/score'
import type { DatabaseProblem, HistoryResult, SaveResult } from '../core/session'
import { createElement, getElement } from './dom'

const LEVEL_NAMES: Record<LevelId, string> = {
  beginner: 'Iniciante',
  amateur: 'Amador',
  intermediate: 'Intermediário',
  advanced: 'Avançado',
  professional: 'Profissional',
}

/** Before this many notes, the percentage jumps too much to mean anything. */
const MIN_NOTES = 8
const HOT_STREAK = 20
const STEADY_MS = 12
const RECALIBRATE_MS = 25

/** Puts the player's tendency into words, instead of showing a deviation in milliseconds. */
function describeTiming(medianMs: number | null): string {
  if (medianMs === null) return ''
  const size = Math.abs(medianMs)
  if (size <= STEADY_MS) return 'Seu tempo está bem em cima do clique.'
  const tendency = medianMs < 0 ? 'adiantar' : 'atrasar'
  if (size <= RECALIBRATE_MS) return `Você tende a ${tendency} um pouco.`
  return `Você tende a ${tendency}. Se isso sempre acontece, calibre de novo.`
}

function describeNextLevel(accuracy: number): string {
  const next = nextLevel(levelOf(accuracy))
  if (!next) return 'Nível máximo!'
  const points = toPercent(next.minAccuracy) - toPercent(accuracy)
  return `${points === 1 ? 'Falta 1 ponto' : `Faltam ${points} pontos`} para ${LEVEL_NAMES[next.id]}.`
}

const PROBLEMS: Record<DatabaseProblem, string> = {
  'not-configured': 'falta o arquivo .env, criado pelo script de instalação',
  unreachable: 'o PostgreSQL está desligado',
  'wrong-password': 'a senha do arquivo .env não é aceita pelo PostgreSQL',
  'no-database': 'o banco drum_trainer não existe; rode o script de instalação',
  other: 'o PostgreSQL devolveu um erro',
}

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

/** Shows the score: live beside the lanes and, at the end, on the result card. */
export function createScoreView() {
  const ring = getElement('ring')
  const accuracyEl = getElement('accuracy')
  const streakEl = getElement('streak')
  const bestStreakEl = getElement('best-streak')
  const recordEl = getElement('record')
  const countEls = {
    good: getElement('count-good'),
    early: getElement('count-early'),
    late: getElement('count-late'),
    missed: getElement('count-missed'),
    extra: getElement('count-extra'),
  }
  const levelItems = LEVELS.map((level) => {
    const item = createElement('li', '')
    item.append(
      createElement('span', LEVEL_NAMES[level.id]),
      createElement('span', `${toPercent(level.minAccuracy)}%`),
    )
    return item
  })
  getElement('levels').append(...levelItems)

  return {
    update(score: Score): void {
      const known = score.total >= MIN_NOTES
      const percent = toPercent(score.accuracy)
      accuracyEl.textContent = known ? `${percent}%` : '–'
      ring.style.strokeDasharray = `${known ? percent : 0} 100`
      // The round line cap would still draw a dot at zero.
      ring.style.opacity = known && percent > 0 ? '1' : '0'
      const current = known ? LEVELS.indexOf(levelOf(score.accuracy)) : -1
      levelItems.forEach((item, i) => item.toggleAttribute('aria-current', i === current))

      streakEl.textContent = String(score.streak)
      streakEl.classList.toggle('hot', score.streak >= HOT_STREAK)
      bestStreakEl.textContent = String(score.bestStreak)
      for (const [type, element] of Object.entries(countEls)) {
        element.textContent = String(score.counts[type as keyof typeof countEls])
      }
    },

    showHistory({ history, problem }: HistoryResult): void {
      const recent = history?.recent ?? []
      getElement('history').replaceChildren(
        ...recent.map(({ startedAt, accuracy }) => {
          const item = createElement('li', '')
          item.append(
            createElement('span', formatDate(startedAt)),
            createElement('strong', `${toPercent(accuracy)}%`),
          )
          return item
        }),
      )
      const note = getElement('history-problem')
      note.textContent = problem
        ? `Histórico indisponível: ${PROBLEMS[problem]}.`
        : 'Nenhuma ainda. Toque até o fim para salvar.'
      note.hidden = recent.length > 0
    },

    /** Null while the session is still being saved. */
    showSaved(result: SaveResult | null): void {
      const problem = result?.problem
      getElement('save-status').textContent = !result
        ? 'Salvando…'
        : problem
          ? `Sessão guardada no computador, porque ${PROBLEMS[problem]}. Ela irá para o banco quando isso for resolvido.`
          : 'Sessão salva.'
    },

    showSaveError(detail: string): void {
      getElement('save-status').textContent = `Não foi possível guardar a sessão. Detalhe: ${detail}`
    },

    showRecord(accuracy: number | null): void {
      recordEl.textContent = accuracy === null ? '–' : `${toPercent(accuracy)}%`
    },

    showResult(score: Score, newRecord: boolean): void {
      const level = levelOf(score.accuracy)
      getElement('new-record').hidden = !newRecord
      getElement('result-stars').replaceChildren(
        ...LEVELS.map((_, i) => createElement('span', '★', i <= LEVELS.indexOf(level) ? 'on' : '')),
      )
      getElement('result-level').textContent = LEVEL_NAMES[level.id]
      getElement('result-accuracy').textContent = `${toPercent(score.accuracy)}%`

      const { good, early, late, missed, extra } = score.counts
      const parts = [
        ['good', good],
        ['off', early + late],
        ['missed', missed + extra],
      ] as const
      getElement('result-bar').replaceChildren(
        ...parts
          .filter(([, count]) => count > 0)
          .map(([className, count]) => {
            const part = createElement('span', '', className)
            part.style.flexGrow = String(count)
            return part
          }),
      )
      const articulation = score.wrongArticulation
        ? `Em ${score.wrongArticulation === 1 ? '1 nota' : `${score.wrongArticulation} notas`}, o chimbal estava aberto ou a caixa foi no aro.`
        : ''
      getElement('result-tip').textContent = [
        describeNextLevel(score.accuracy),
        describeTiming(score.medianDeltaMs),
        articulation,
      ]
        .filter(Boolean)
        .join(' ')
    },
  }
}
