import type { AppApi } from '../../electron/preload'
import type { MidiMessage } from '../core/types'
import { MidiConnection, type ConnectionState, type Device } from '../midi/connection'
import { findProfile, HitMapper } from '../midi/profile'
import { getElement } from './dom'
import { createMonitor } from './monitor'
import { createPractice } from './practice'

declare global {
  interface Window {
    drumTrainer: AppApi
  }
}

const DEVICE_KEY = 'midi-device'

const profileEl = getElement('profile')
const statusEl = getElement('status')
const helpEl = getElement('help')
const deviceSelect = getElement<HTMLSelectElement>('devices')
const retryButton = getElement<HTMLButtonElement>('retry')
const tabs = {
  practice: { button: getElement('tab-practice'), view: getElement('practice-view') },
  monitor: { button: getElement('tab-monitor'), view: getElement('monitor-view') },
}

const monitor = createMonitor()
const practice = createPractice()
let mapper: HitMapper | null = null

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
  const connectedTo = state.type === 'connected' ? state.name : null
  if (connectedTo) {
    localStorage.setItem(DEVICE_KEY, connectedTo)
    selectProfile(connectedTo)
  }
  monitor.setConnection(connectedTo, mapper?.profile ?? null)
  practice.setReady(connectedTo !== null && mapper !== null)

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
}

function selectProfile(deviceName: string): void {
  const profile = findProfile(deviceName)
  if (profile !== mapper?.profile) mapper = profile && new HitMapper(profile)
  profileEl.textContent = profile ? `Perfil: ${profile.name}` : 'Módulo sem perfil'
}

function handleMessage(message: MidiMessage): void {
  const mapped = mapper?.map(message) ?? { type: 'unmapped' as const }
  if (mapped.type === 'hit') practice.handleHit(mapped.hit)
  monitor.handleMessage(message, mapped)
}

function showTab(name: keyof typeof tabs): void {
  if (name !== 'practice') practice.stop()
  monitor.setVisible(name === 'monitor')
  for (const [key, { button, view }] of Object.entries(tabs)) {
    button.setAttribute('aria-pressed', String(key === name))
    view.hidden = key !== name
  }
}

const connection = new MidiConnection({
  requestAccess: () => navigator.requestMIDIAccess({ sysex: false }),
  onStateChange: showState,
  onMessage: handleMessage,
  preferredName: localStorage.getItem(DEVICE_KEY),
})

deviceSelect.addEventListener('change', () => void connection.select(deviceSelect.value))
retryButton.addEventListener('click', () => void connection.retry())
tabs.practice.button.addEventListener('click', () => showTab('practice'))
tabs.monitor.button.addEventListener('click', () => showTab('monitor'))

void connection.start()
