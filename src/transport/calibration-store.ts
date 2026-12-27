import { readStored, store } from '../storage'

const STORAGE_KEY = 'calibrations'

/** Each output has its own delay, so calibrations are stored by device name. */
export async function currentOutputName(): Promise<string> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  const outputs = devices.filter((d) => d.kind === 'audiooutput')
  const current = outputs.find((d) => d.deviceId === 'default') ?? outputs[0]
  return current?.label || 'default'
}

export function readCalibration(outputName: string): number | null {
  const value = readStored<Record<string, number>>(STORAGE_KEY, {})[outputName]
  return Number.isFinite(value) ? value! : null
}

export function saveCalibration(outputName: string, offsetMs: number): void {
  const calibrations = readStored<Record<string, number>>(STORAGE_KEY, {})
  store(STORAGE_KEY, { ...calibrations, [outputName]: offsetMs })
}
