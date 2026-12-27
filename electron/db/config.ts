import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

/**
 * Reads a variable from the environment or from the first folder with a `.env` that has it.
 * The file holds the database password, so its content never goes to the screen or the log.
 */
export function readSetting(name: string, folders: readonly string[]): string | null {
  if (process.env[name]) return process.env[name]
  for (const folder of folders) {
    try {
      const value = parseEnv(readFileSync(join(folder, '.env'), 'utf8'))[name]
      if (value) return value
    } catch {
      // No .env in this folder.
    }
  }
  return null
}
