/** Reads a JSON value from localStorage, falling back when it is absent or broken. */
export function readStored<T>(key: string, fallback: T): T {
  try {
    const text = localStorage.getItem(key)
    return text === null ? fallback : (JSON.parse(text) as T)
  } catch {
    return fallback
  }
}

export const store = (key: string, value: unknown): void =>
  localStorage.setItem(key, JSON.stringify(value))
