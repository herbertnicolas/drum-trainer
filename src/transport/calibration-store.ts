const STORAGE_KEY = 'calibrations'

/** Each output has its own delay, so calibrations are stored by device name. */
export async function currentOutputName(): Promise<string> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  const outputs = devices.filter((d) => d.kind === 'audiooutput')
  const current = outputs.find((d) => d.deviceId === 'default') ?? outputs[0]
  return current?.label || 'default'
}

function readAll(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

export function readCalibration(outputName: string): number | null {
  const value = readAll()[outputName]
  return Number.isFinite(value) ? value! : null
}

export function saveCalibration(outputName: string, offsetMs: number): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readAll(), [outputName]: offsetMs }))
}
