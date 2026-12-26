import { existsSync } from 'node:fs'
import { join, win32 } from 'node:path'

/**
 * App data folder. On Windows it lives on D:\ instead of Electron's default,
 * C:\Users\...\AppData. DRUM_TRAINER_DATA points it somewhere else.
 */
export function resolveDataDir(
  defaultDir: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync,
): string {
  if (env.DRUM_TRAINER_DATA) return env.DRUM_TRAINER_DATA
  if (platform === 'win32' && exists('D:\\')) {
    return win32.join('D:\\', 'apps', 'drum-trainer', 'data')
  }
  return defaultDir
}

export function recordingFileName(startedAt: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${startedAt.getFullYear()}-${pad(startedAt.getMonth() + 1)}-${pad(startedAt.getDate())}`
  const time = `${pad(startedAt.getHours())}-${pad(startedAt.getMinutes())}-${pad(startedAt.getSeconds())}`
  return `recording_${date}_${time}.json`
}

export const recordingsDir = (dataDir: string): string => join(dataDir, 'recordings')
