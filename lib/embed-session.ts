/**
 * Embedded-view helpers shared by the app shell and unit tests.
 *
 * - Per-host proxy-vs-direct decisions and recent embed failures are cached in
 *   memory for the current session, so reopening a source does not repeat the
 *   up-front proxy probe or wait out the direct-frame timeout again.
 * - The last proxied page visited per host is remembered in safe local storage
 *   so reopening a reader resumes where the user left off.
 * - Deep-link helpers keep the embedded page in the address bar so reloading
 *   or sharing the PWA can restore it.
 */

import { safeStorage } from './storage.ts'

export const EMBED_DECISION_TTL_MS = 30 * 60_000
export const EMBED_FAILURE_TTL_MS = 10 * 60_000
export const MAX_EMBED_EXTERNAL_HOSTS = 100
export const EMBED_LAST_KEY = 'perry-hub-embed-last'
const MAX_LAST_HOSTS = 100
const MAX_URL_LENGTH = 2048
const MAX_EMBED_NAME = 120

const HOST_PATTERN =
  /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

/** Lower-case hostname for a URL (or a bare host). Empty string when invalid. */
export function normalizeHost(value: string): string {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!raw) return ''
  const candidate = raw.includes('://') ? hostOfUrl(raw) : raw.replace(/\.$/, '')
  return HOST_PATTERN.test(candidate) ? candidate : ''
}

/** Hostname of an http(s) URL, or empty string. */
export function hostOfUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    return url.hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return ''
  }
}

/** Validates the "always open in a new tab" host list from settings/backups. */
export function normalizeEmbedExternalHosts(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) return undefined
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of input) {
    if (typeof item !== 'string') continue
    const host = normalizeHost(item)
    if (!host || seen.has(host)) continue
    seen.add(host)
    out.push(host)
    if (out.length >= MAX_EMBED_EXTERNAL_HOSTS) break
  }
  return out
}

/** True when the URL/host is marked to skip the embedded view. */
export function isHostMarkedExternal(list: string[] | undefined | null, urlOrHost: string): boolean {
  if (!list || list.length === 0) return false
  const host = normalizeHost(urlOrHost)
  if (!host) return false
  return list.some((item) => normalizeHost(item) === host)
}

/** Proxy frame URL for an upstream page. */
export function buildProxyFrameUrl(rawUrl: string): string {
  return `/api/proxy?url=${encodeURIComponent(rawUrl)}`
}

export interface EmbedDecision {
  direct: boolean
  at: number
}

export interface EmbedMemory {
  getDecision(host: string): EmbedDecision | null
  setDecision(host: string, direct: boolean): void
  clearDecision(host: string): void
  getFailure(host: string): string | null
  setFailure(host: string, message: string): void
  clearFailure(host: string): void
  clearHost(host: string): void
  clear(): void
}

/** Session memory for embed decisions/failures. Pure factory so tests can inject a clock. */
export function createEmbedMemory(now: () => number = Date.now): EmbedMemory {
  const decisions = new Map<string, EmbedDecision>()
  const failures = new Map<string, { message: string; at: number }>()

  const prune = () => {
    const stamp = now()
    for (const [host, entry] of decisions) {
      if (stamp - entry.at >= EMBED_DECISION_TTL_MS) decisions.delete(host)
    }
    for (const [host, entry] of failures) {
      if (stamp - entry.at >= EMBED_FAILURE_TTL_MS) failures.delete(host)
    }
    if (decisions.size > 500) decisions.delete(decisions.keys().next().value as string)
    if (failures.size > 500) failures.delete(failures.keys().next().value as string)
  }

  return {
    getDecision(host) {
      const key = normalizeHost(host)
      if (!key) return null
      const entry = decisions.get(key)
      if (!entry) return null
      if (now() - entry.at >= EMBED_DECISION_TTL_MS) {
        decisions.delete(key)
        return null
      }
      return entry
    },
    setDecision(host, direct) {
      const key = normalizeHost(host)
      if (!key) return
      prune()
      decisions.set(key, { direct: !!direct, at: now() })
    },
    clearDecision(host) {
      decisions.delete(normalizeHost(host))
    },
    getFailure(host) {
      const key = normalizeHost(host)
      if (!key) return null
      const entry = failures.get(key)
      if (!entry) return null
      if (now() - entry.at >= EMBED_FAILURE_TTL_MS) {
        failures.delete(key)
        return null
      }
      return entry.message
    },
    setFailure(host, message) {
      const key = normalizeHost(host)
      if (!key) return
      prune()
      failures.set(key, { message: message || 'Embedded view unavailable.', at: now() })
    },
    clearFailure(host) {
      failures.delete(normalizeHost(host))
    },
    clearHost(host) {
      const key = normalizeHost(host)
      decisions.delete(key)
      failures.delete(key)
    },
    clear() {
      decisions.clear()
      failures.clear()
    },
  }
}

export const embedMemory = createEmbedMemory()

// --- Last visited proxy page per host (resume) ---

function readLastMap(): Record<string, string> {
  const raw = safeStorage.getJSON<unknown>(EMBED_LAST_KEY)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const [host, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) continue
    const key = normalizeHost(host)
    if (!key) continue
    try {
      const url = new URL(value)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
      if (url.hostname.toLowerCase().replace(/\.$/, '') !== key) continue
      out[key] = url.href
    } catch {
      // skip malformed entries
    }
  }
  return out
}

function writeLastMap(map: Record<string, string>): void {
  const entries = Object.entries(map)
  while (entries.length > MAX_LAST_HOSTS) entries.shift()
  safeStorage.setJSON(EMBED_LAST_KEY, Object.fromEntries(entries))
}

/**
 * Returns the saved page for this URL's origin when it differs from the
 * requested page. Only same-origin http(s) URLs are ever resumed.
 */
export function getLastEmbedUrl(rawUrl: string): string | null {
  try {
    const requested = new URL(rawUrl)
    if (requested.protocol !== 'http:' && requested.protocol !== 'https:') return null
    const host = hostOfUrl(rawUrl)
    if (!host) return null
    const saved = readLastMap()[host]
    if (!saved) return null
    const url = new URL(saved)
    if (url.origin !== requested.origin) return null
    return url.href === requested.href ? null : url.href
  } catch {
    return null
  }
}

/** Persists the last proxied page for its host so the next open can resume it. */
export function rememberEmbedUrl(rawUrl: string): void {
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return
    if (url.href.length > MAX_URL_LENGTH) return
    const host = hostOfUrl(rawUrl)
    if (!host) return
    const map = readLastMap()
    delete map[host]
    map[host] = url.href
    writeLastMap(map)
  } catch {
    // ignore malformed URLs
  }
}

export function forgetLastEmbedUrl(rawUrlOrHost: string): void {
  const host = normalizeHost(rawUrlOrHost)
  if (!host) return
  const map = readLastMap()
  if (!(host in map)) return
  delete map[host]
  writeLastMap(map)
}

export function clearLastEmbedUrls(): void {
  safeStorage.removeItem(EMBED_LAST_KEY)
}

// --- Deep links / address-bar state ---

export function sanitizeEmbedName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EMBED_NAME)
}

/** Builds the shareable/reloadable app URL for an embedded page. */
export function buildEmbedDeepLink(baseHref: string, embedUrl: string, name: string): string {
  const url = new URL(baseHref)
  url.searchParams.set('embed', embedUrl)
  const clean = sanitizeEmbedName(name)
  if (clean) url.searchParams.set('name', clean)
  else url.searchParams.delete('name')
  url.hash = ''
  return url.toString()
}

/** Reads `?embed=<url>&name=<name>` from a location search string. */
export function parseEmbedDeepLink(search: string): { url: string; name: string } | null {
  let params: URLSearchParams
  try {
    params = new URLSearchParams(search)
  } catch {
    return null
  }
  const raw = (params.get('embed') || '').trim()
  if (!raw || raw.length > MAX_URL_LENGTH) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return { url: url.href, name: sanitizeEmbedName(params.get('name')) }
  } catch {
    return null
  }
}

/** Removes embed/name params from an app URL, keeping other query params/hash. */
export function removeEmbedParamsFromHref(href: string): string {
  try {
    const url = new URL(href)
    url.searchParams.delete('embed')
    url.searchParams.delete('name')
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/'
  }
}
