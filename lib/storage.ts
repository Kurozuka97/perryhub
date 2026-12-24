/**
 * Safe synchronous storage for Safari / iOS.
 *
 * Accessing `localStorage` / `sessionStorage` can THROW on iOS (Settings →
 * Safari → Block All Cookies, Lockdown Mode, some in-app browsers) rather
 * than merely returning null. Every read/write in the app goes through these
 * helpers so a blocked store degrades to an in-memory map instead of crashing
 * or hanging the boot sequence.
 */

export type StorageKind = 'local' | 'session'

const memory: Record<StorageKind, Map<string, string>> = {
  local: new Map(),
  session: new Map(),
}

function realStorage(kind: StorageKind): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    const store = kind === 'local' ? window.localStorage : window.sessionStorage
    const probe = '__perry_storage_probe__'
    store.setItem(probe, '1')
    store.removeItem(probe)
    return store
  } catch {
    return null
  }
}

export const safeStorage = {
  getItem(key: string, kind: StorageKind = 'local'): string | null {
    try {
      const value = realStorage(kind)?.getItem(key)
      if (value !== null && value !== undefined) return value
    } catch {
      // fall through to the in-memory fallback
    }
    return memory[kind].get(key) ?? null
  },

  setItem(key: string, value: string, kind: StorageKind = 'local'): void {
    // Always remember in memory too — persistent writes can fail on quota.
    memory[kind].set(key, value)
    try {
      realStorage(kind)?.setItem(key, value)
    } catch {
      // Storage full / blocked — memory copy above keeps this session working.
    }
  },

  removeItem(key: string, kind: StorageKind = 'local'): void {
    memory[kind].delete(key)
    try {
      realStorage(kind)?.removeItem(key)
    } catch {
      // ignore
    }
  },

  getJSON<T>(key: string, kind: StorageKind = 'local'): T | null {
    const raw = this.getItem(key, kind)
    if (!raw) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  },

  setJSON(key: string, value: unknown, kind: StorageKind = 'local'): void {
    try {
      this.setItem(key, JSON.stringify(value), kind)
    } catch {
      // ignore serialization issues
    }
  },
}
