/**
 * Async TTL cache backed by IndexedDB with a sessionStorage fallback.
 *
 * iOS Safari enforces a ~5MB sessionStorage quota (which the old cache blew
 * through with large repo indexes / IPTV playlists and then silently failed),
 * while IndexedDB has a much larger quota. If IndexedDB is unavailable
 * (private mode edge cases, blocked storage) we fall back to safeStorage.
 */

import { safeStorage } from './storage'

interface CacheEntry<T> {
  value: T
  cachedAt: number
}

const DB_NAME = 'perryhub-cache'
const STORE_NAME = 'kv'
const DB_VERSION = 1

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'))
      request.onblocked = () => reject(new Error('IndexedDB open blocked'))
    }).catch((error) => {
      dbPromise = null
      throw error
    })
  }
  return dbPromise
}

function idbGet<T>(key: string): Promise<CacheEntry<T> | undefined> {
  return openDb().then(
    (db) =>
      new Promise<CacheEntry<T> | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const req = tx.objectStore(STORE_NAME).get(key)
        req.onsuccess = () => resolve(req.result as CacheEntry<T> | undefined)
        req.onerror = () => reject(req.error || new Error('IndexedDB read failed'))
      }),
  )
}

function idbPut(key: string, entry: CacheEntry<unknown>): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put({ key, ...entry })
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'))
        tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'))
      }),
  )
}

function idbDelete(key: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).delete(key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error || new Error('IndexedDB delete failed'))
      }),
  )
}

export async function readCache<T>(key: string, ttlMs: number): Promise<T | null> {
  try {
    const entry = await idbGet<T>(key)
    if (entry) {
      if (Date.now() - entry.cachedAt <= ttlMs) return entry.value
      idbDelete(key).catch(() => {})
      return null
    }
  } catch {
    // IndexedDB unavailable — try the sessionStorage fallback below.
  }

  const fallback = safeStorage.getJSON<CacheEntry<T>>(key, 'session')
  if (!fallback) return null
  if (Date.now() - fallback.cachedAt > ttlMs) {
    safeStorage.removeItem(key, 'session')
    return null
  }
  return fallback.value
}

export async function writeCache<T>(key: string, value: T): Promise<void> {
  const entry: CacheEntry<T> = { value, cachedAt: Date.now() }
  try {
    await idbPut(key, entry)
    return
  } catch {
    // Fall through to sessionStorage (best-effort; may hit quota limits).
  }
  safeStorage.setJSON(key, entry, 'session')
}

/**
 * Clears cached repo/IPTV data, the IndexedDB store and the service-worker
 * caches (settings/bookmarks are untouched). Used by Settings → Clear cache.
 */
export async function clearAppCache(): Promise<void> {
  try {
    if (dbPromise) {
      const db = await dbPromise.catch(() => null)
      db?.close()
      dbPromise = null
    }
  } catch {
    dbPromise = null
  }
  try {
    if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase(DB_NAME)
  } catch {
    // ignore
  }
  try {
    safeStorage.removeItem('repos_cache_v1', 'session')
    safeStorage.removeItem('iptv_channels_cache_v1', 'session')
  } catch {
    // ignore
  }
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((key) => key.startsWith('perryhub-')).map((key) => caches.delete(key)),
      )
    }
  } catch {
    // ignore
  }
}
