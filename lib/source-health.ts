import { BROWSER_REQUIRED_CODES, DEAD_CODES } from './proxy-codes.ts'

export type SourceHealthStatus = 'checking' | 'ok' | 'blocked' | 'slow' | 'dead'

// Codes that mean "alive but not proxied-able" beyond the shared set.
const EXTRA_BLOCKED_CODES = new Set(['HOST_NOT_ALLOWED'])

// Cache entries expire after 5 minutes so status stays fresh
const CACHE_TTL_MS = 5 * 60 * 1000
const cache = new Map<string, { status: SourceHealthStatus; ts: number }>()

function getCached(url: string): { status: SourceHealthStatus; ts: number } | null {
  const entry = cache.get(url)
  if (!entry) return null
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    cache.delete(url)
    return null
  }
  return entry
}

function setCached(url: string, status: SourceHealthStatus) {
  cache.set(url, { status, ts: Date.now() })
}

// Max concurrent checks — raised from 4 to 6
let active = 0
const queue: Array<() => void> = []
const MAX_CONCURRENT = 6

function enqueue(fn: () => void) {
  if (active < MAX_CONCURRENT) {
    active++
    fn()
  } else {
    queue.push(fn)
  }
}

function dequeue() {
  active--
  if (queue.length > 0) {
    const next = queue.shift()!
    active++
    next()
  }
}

// Thresholds
const TIMEOUT_MS = 10_000   // total timeout
const SLOW_THRESHOLD_MS = 5_000  // mark as slow if response takes longer than this

export function checkSourceHealth(
  url: string,
  onResult: (status: SourceHealthStatus, checkedAt: number) => void
): void {
  if (url === '#' || !url.startsWith('http')) {
    onResult('dead', Date.now())
    return
  }

  const cached = getCached(url)
  if (cached) {
    onResult(cached.status, cached.ts)
    return
  }

  enqueue(async () => {
    const start = Date.now()

    const finish = (status: SourceHealthStatus) => {
      setCached(url, status)
      onResult(status, Date.now())
    }

    try {
      // check=1 is a headers-only probe — the old full fetch downloaded an
      // entire upstream page for every card that scrolled into view.
      const proxyUrl = `/api/proxy?check=1&url=${encodeURIComponent(url)}`
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

      const res = await fetch(proxyUrl, { signal: controller.signal })
      clearTimeout(timer)

      const elapsed = Date.now() - start

      // Check proxy error code header first — most reliable signal
      const proxyErrorCode = res.headers.get('X-Proxy-Error-Code') || ''

      if (BROWSER_REQUIRED_CODES.has(proxyErrorCode) || EXTRA_BLOCKED_CODES.has(proxyErrorCode)) {
        return finish('blocked')
      }

      // Timeout from proxy side = slow/unreachable, not hard dead
      if (proxyErrorCode === 'UPSTREAM_TIMEOUT') return finish('slow')

      // Our own rate limiter or a slow upstream — retry later, not dead
      if (proxyErrorCode === 'RATE_LIMITED') return finish('slow')

      if (DEAD_CODES.has(proxyErrorCode)) return finish('dead')

      if (!res.ok) return finish('dead')

      // Site responded but took a while
      if (elapsed > SLOW_THRESHOLD_MS) return finish('slow')

      finish('ok')
    } catch (err) {
      // AbortError = our own timeout
      if (err instanceof DOMException && err.name === 'AbortError') {
        finish('slow')
      } else {
        finish('dead')
      }
    } finally {
      dequeue()
    }
  })
}

// Force recheck — clears cache for a URL and runs fresh check
export function recheckSourceHealth(
  url: string,
  onResult: (status: SourceHealthStatus, checkedAt?: number) => void
): void {
  cache.delete(url)
  onResult('checking')
  checkSourceHealth(url, onResult)
}

/** Drops every cached result so the next check probes upstream again. */
export function clearSourceHealthCache(): void {
  cache.clear()
}

/** Returns the cached status + timestamp without triggering a probe. */
export function peekSourceHealth(url: string): { status: SourceHealthStatus; checkedAt: number } | null {
  const cached = getCached(url)
  return cached ? { status: cached.status, checkedAt: cached.ts } : null
}
