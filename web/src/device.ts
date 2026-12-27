/**
 * What this browser remembers between page loads. The records themselves live on
 * the server; this only bridges a reload, a closed tab or a lost connection.
 */
const PREFIX = 'skill-trail.'

/** Used when the browser refuses storage, so the app still works until the page closes. */
const memory = new Map<string, string>()

export function readStored(key: string): unknown {
  const name = PREFIX + key
  let text = memory.get(name) ?? null
  try {
    text = window.localStorage.getItem(name) ?? text
  } catch {
    // Storage is blocked. The copy in memory is all there is.
  }
  if (text === null) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export function writeStored(key: string, value: unknown): void {
  const name = PREFIX + key
  const text = JSON.stringify(value)
  try {
    window.localStorage.setItem(name, text)
    memory.delete(name)
  } catch {
    memory.set(name, text)
  }
}

export function forgetStored(key: string): void {
  const name = PREFIX + key
  memory.delete(name)
  try {
    window.localStorage.removeItem(name)
  } catch {
    // Nothing was stored.
  }
}

/** Calls this when another window of this browser changes what is stored. */
export function onStoredChange(key: string, listener: (value: unknown) => void): () => void {
  const follow = (event: StorageEvent) => {
    if (event.key === PREFIX + key) listener(readStored(key))
  }
  window.addEventListener('storage', follow)
  return () => window.removeEventListener('storage', follow)
}
