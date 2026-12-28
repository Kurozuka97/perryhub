/** Recent home-screen searches persisted locally (safeStorage-backed). */

import { safeStorage } from './storage.ts'

export const RECENT_SEARCHES_KEY = 'perry-hub-recent-searches'
export const MAX_RECENT_SEARCHES = 8
const MAX_QUERY_LENGTH = 60

export function normalizeSearchQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH)
}

/** Returns a new most-recent-first list with `query` de-duplicated case-insensitively. */
export function addRecentSearch(list: string[], query: string): string[] {
  const normalized = normalizeSearchQuery(query)
  if (!normalized) return list.slice(0, MAX_RECENT_SEARCHES)
  const lower = normalized.toLowerCase()
  const rest = list.filter((item) => typeof item === 'string' && item.toLowerCase() !== lower)
  return [normalized, ...rest].slice(0, MAX_RECENT_SEARCHES)
}

export function removeRecentSearch(list: string[], query: string): string[] {
  const lower = query.toLowerCase()
  return list.filter((item) => item.toLowerCase() !== lower)
}

export function sanitizeRecentSearches(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const normalized = normalizeSearchQuery(item)
    if (!normalized) continue
    const lower = normalized.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    out.push(normalized)
    if (out.length >= MAX_RECENT_SEARCHES) break
  }
  return out
}

export function loadRecentSearches(): string[] {
  return sanitizeRecentSearches(safeStorage.getJSON<unknown>(RECENT_SEARCHES_KEY))
}

export function saveRecentSearches(list: string[]): void {
  safeStorage.setJSON(RECENT_SEARCHES_KEY, sanitizeRecentSearches(list))
}

export function clearRecentSearches(): void {
  safeStorage.removeItem(RECENT_SEARCHES_KEY)
}
