import type { AppApi } from '../../electron/preload'
import type { MidiMessage } from '../core/types'
import { MidiConnection, type ConnectionState, type Device } from '../midi/connection'
import { parseMessage } from '../midi/message'
import { findProfile, HitMapper, type MappedMessage } from '../midi/profile'
import { Recorder } from '../midi/recording'
import { SignalSummary, type SignalStats } from '../midi/summary'
import { PIECE_LABELS, PIECES } from './pieces'

declare global {
  interface Window {
    drumTrainer: AppApi
  }
}

const MAX_EVENTS = 60
const DEVICE_KEY = 'midi-device'

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Element #${id} does not exist`)
  return element as T
}

const profileEl = getElement('profile')
const statusEl = getElement('status')
const helpEl = getElement('help')
const deviceSelect = getElement<HTMLSelectElement>('devices')
const retryButton = getElement<HTMLButtonElement>('retry')
const recordButton = getElement<HTMLButtonElement>('record')
const noticeEl = getElement('notice')
const piecesEl = getElement('pieces')
const summaryEl = getElement('summary')
const emptyEl = getElement('empty')
const eventsEl = getElement('events')

const summary = new SignalSummary()
let recentMessages: { message: MidiMessage; mapped: MappedMessage }[] = []
let mapper: HitMapper | null = null
let recorder: Recorder | null = null
let connectedTo: string | null = null
let renderRequested = false

function describeState(state: ConnectionState): { text: string; help?: string } {
  switch (state.type) {
    case 'starting':
      return { text: 'Procurando a bateria…' }
    case 'connected':
      return { text: 'Conectada' }
    case 'no-device':
      return {
        text: 'Nenhuma bateria encontrada',
        help: 'Ligue o módulo e conecte o cabo USB. O app conecta sozinho quando ele aparecer.',
      }
    case 'disconnected':
      return {
        text: 'Desconectada',
        help: `Aguardando “${state.name}”. O app reconecta sozinho quando o cabo voltar.`,
      }
    case 'port-busy':
      return {
        text: 'Não foi possível abrir a bateria',
        help: `Outro programa pode estar usando “${state.name}”. Feche-o e clique em Tentar de novo. Detalhe: ${state.detail}`,
      }
    case 'no-access':
      return {
        text: 'Sem acesso ao MIDI',
        help: `O Windows não liberou o acesso às portas MIDI. Clique em Tentar de novo. Detalhe: ${state.detail}`,
      }
  }
}

function showState(state: ConnectionState, devices: Device[]): void {
  const { text, help } = describeState(state)
  connectedTo = state.type === 'connected' ? state.name : null
  if (connectedTo) localStorage.setItem(DEVICE_KEY, connectedTo)

  if (connectedTo) selectProfile(connectedTo)

  statusEl.textContent = text
  statusEl.dataset.type = state.type
  helpEl.textContent = help ?? ''
  helpEl.hidden = !help
  retryButton.hidden = state.type === 'connected' || state.type === 'starting'

  const options = devices.map((d) => {
    const option = new Option(d.name, d.id)
    option.selected = d.name === connectedTo
    return option
  })
  if (!connectedTo) options.unshift(new Option('Escolha um dispositivo', '', true, true))
  deviceSelect.replaceChildren(...options)
  deviceSelect.hidden = devices.length === 0
  // A running recording survives a dropped cable, so nothing already played is lost.
  recordButton.disabled = !connectedTo && !recorder
}

function selectProfile(deviceName: string): void {
  const profile = findProfile(deviceName)
  if (profile !== mapper?.profile) mapper = profile && new HitMapper(profile)
  profileEl.textContent = profile ? `Perfil: ${profile.name}` : 'Módulo sem perfil'
}

function handleMessage(message: MidiMessage): void {
  summary.add(message)
  recorder?.add(message)
  const mapped = mapper?.map(message) ?? { type: 'unmapped' as const }
  recentMessages.unshift({ message, mapped })
  if (recentMessages.length > MAX_EVENTS) recentMessages.length = MAX_EVENTS
  requestRender()
}

function requestRender(): void {
  if (renderRequested) return
  renderRequested = true
  requestAnimationFrame(() => {
    renderRequested = false
    render()
  })
}

function createElement(tag: string, text: string, className?: string): HTMLElement {
  const element = document.createElement(tag)
  element.textContent = text
  if (className) element.className = className
  return element
}

const SIGNAL_LABELS = { note: 'Nota', control: 'Controle', pressure: 'Pressão' } as const

function createSummaryRow(signal: SignalStats): HTMLElement {
  const row = document.createElement('tr')
  row.dataset.signal = signal.key
  // The interval only helps for hits: a continuous controller changes fast by nature.
  const interval =
    signal.type === 'note' && signal.minIntervalMs !== null
      ? `${signal.minIntervalMs.toFixed(0)} ms`
      : '–'
  const piece = signal.type === 'note' ? mapper?.profile.notes.get(signal.number) : undefined
  row.append(
    createElement('td', `${SIGNAL_LABELS[signal.type]} ${signal.number}`),
    createElement('td', piece ? PIECE_LABELS[piece] : '–'),
    createElement('td', String(signal.channel)),
    createElement('td', String(signal.count)),
    createElement('td', String(signal.last)),
    createElement('td', `${signal.min} a ${signal.max}`),
    createElement('td', interval),
  )
  return row
}

function describeMessage(
  { bytes }: MidiMessage,
  mapped: MappedMessage,
): { text: string; className: string } {
  if (mapped.type === 'hit') {
    const { piece, velocity } = mapped.hit
    return { text: `${PIECE_LABELS[piece]}, força ${velocity}`, className: 'note' }
  }
  if (mapped.type === 'double-trigger') {
    return { text: `${PIECE_LABELS[mapped.piece]}, disparo duplo ignorado`, className: 'muted' }
  }
  const e = parseMessage(bytes)
  switch (e.type) {
    case 'note':
      return { text: `Nota ${e.note}, força ${e.velocity}`, className: 'note' }
    case 'note-off':
      return { text: `Nota ${e.note} solta`, className: 'muted' }
    case 'control':
      return { text: `Controle ${e.controller}, valor ${e.value}`, className: 'control' }
    case 'pressure':
      return { text: `Pressão na nota ${e.note}, valor ${e.value}`, className: 'control' }
    case 'other':
      return { text: 'Outro sinal', className: 'muted' }
  }
}

function render(): void {
  const signals = summary.list()
  summaryEl.replaceChildren(...signals.map(createSummaryRow))
  emptyEl.hidden = signals.length > 0

  eventsEl.replaceChildren(
    ...recentMessages.map(({ message, mapped }) => {
      const { text, className } = describeMessage(message, mapped)
      const item = createElement('li', '', className)
      const rawBytes = message.bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')
      item.append(
        createElement('span', `${(message.timeMs / 1000).toFixed(3)} s`, 'time'),
        createElement('span', text),
        createElement('code', rawBytes),
      )
      return item
    }),
  )
  if (recorder) noticeEl.textContent = `Gravando: ${recorder.count} sinais`
}

function selectPiece(id: string | null): void {
  if (recorder) recorder.piece = id
  for (const button of piecesEl.querySelectorAll('button')) {
    const active = button.dataset.piece === id
    if (active) button.dataset.done = 'true'
    button.setAttribute('aria-pressed', String(active))
  }
}

function showRecording(recording: boolean): void {
  recordButton.textContent = recording ? 'Parar e salvar' : 'Gravar'
  recordButton.classList.toggle('recording', recording)
  for (const button of piecesEl.querySelectorAll('button')) button.disabled = !recording
}

function startRecording(): void {
  if (!connectedTo) return
  recorder = new Recorder(connectedTo, performance.now(), new Date())
  for (const button of piecesEl.querySelectorAll('button')) delete button.dataset.done
  showRecording(true)
  selectPiece(PIECES[0].id)
  noticeEl.textContent = 'Gravando: 0 sinais'
}

async function stopRecording(current: Recorder): Promise<void> {
  if (current.count === 0) {
    recorder = null
    noticeEl.textContent = 'Nada foi tocado, então nada foi salvo.'
  } else {
    recordButton.disabled = true
    try {
      const path = await window.drumTrainer.saveRecording(current.finish())
      recorder = null
      noticeEl.textContent = `Salvo em ${path}`
    } catch (error) {
      // Keep the recording in memory so the player can try saving again.
      noticeEl.textContent = `Não foi possível salvar. Clique em Parar e salvar de novo. Detalhe: ${String(error)}`
      recordButton.disabled = false
      return
    }
  }
  selectPiece(null)
  showRecording(false)
  recordButton.disabled = !connectedTo
}

piecesEl.append(
  ...PIECES.map(({ id, label }) => {
    const button = createElement('button', label) as HTMLButtonElement
    button.dataset.piece = id
    button.disabled = true
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => selectPiece(id))
    return button
  }),
)

const connection = new MidiConnection({
  requestAccess: () => navigator.requestMIDIAccess({ sysex: false }),
  onStateChange: showState,
  onMessage: handleMessage,
  preferredName: localStorage.getItem(DEVICE_KEY),
})

deviceSelect.addEventListener('change', () => void connection.select(deviceSelect.value))
retryButton.addEventListener('click', () => void connection.retry())
recordButton.addEventListener('click', () => {
  if (recorder) void stopRecording(recorder)
  else startRecording()
})
getElement('open-folder').addEventListener('click', () => {
  window.drumTrainer.openRecordingsFolder().catch((error: unknown) => {
    noticeEl.textContent = `Não foi possível abrir a pasta. Detalhe: ${String(error)}`
  })
})
getElement('clear').addEventListener('click', () => {
  summary.clear()
  recentMessages = []
  render()
})

void connection.start()
