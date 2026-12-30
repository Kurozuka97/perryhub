import { REPO_URLS } from '../types.ts'
import { getValidSourceUrl } from '../source-utils.ts'
import { parseRepoPayload } from '../repo-parser.ts'
import { MAX_REPO_BYTES, MAX_REPO_SOURCES, readUpstreamText } from './upstream-body.ts'

interface SourceEntry {
  baseUrl?: string
  sources?: Array<{ baseUrl?: string }>
}

const CACHE_TTL_MS = 10 * 60 * 1000
const SAME_SITE_PREFIXES = new Set(['www', 'm', 'mobile', 'read', 'reader', 'beta', 'app', 'cms', 'wp'])

let cachedHosts: Set<string> | null = null
let cacheExpiresAt = 0
// Keep the last known good hosts so a temporary registry fetch failure
// doesn't suddenly deny all traffic.
let lastGoodHosts: Set<string> | null = null
let inFlight: Promise<Set<string>> | null = null

export function expandAllowedHostVariants(hostname: string): Set<string> {
  const normalized = hostname.toLowerCase()
  const variants = new Set<string>([normalized])
  const labels = normalized.split('.')

  if (labels.length === 2) {
    variants.add(`www.${normalized}`)
    return variants
  }

  const [prefix, ...rest] = labels
  const parentHost = rest.join('.')
  if (parentHost && SAME_SITE_PREFIXES.has(prefix)) {
    variants.add(parentHost)
    if (rest.length === 2) {
      variants.add(`www.${parentHost}`)
    }
  }

  if (prefix === 'www' && parentHost) {
    variants.add(parentHost)
  }

  return variants
}

function collectHostnames(entries: SourceEntry[]): Set<string> {
  const hosts = new Set<string>()

  for (const entry of entries) {
    const validUrl = getValidSourceUrl(entry)
    if (!validUrl) {
      continue
    }

    for (const host of expandAllowedHostVariants(new URL(validUrl).hostname)) {
      hosts.add(host)
    }
  }

  return hosts
}

export async function getAllowedProxyHosts(fetchImpl: typeof fetch = fetch): Promise<Set<string>> {
  const now = Date.now()
  if (cachedHosts && now < cacheExpiresAt) {
    return cachedHosts
  }
  inFlight ??= refreshAllowedProxyHosts(fetchImpl, now).finally(() => { inFlight = null })
  return inFlight
}

async function refreshAllowedProxyHosts(fetchImpl: typeof fetch, now: number): Promise<Set<string>> {
  try {
    // Fetch all repo URLs in parallel — each one is independent; partial
    // failures are OK. (Sequential fetching could exceed the serverless
    // function timeout on cold starts.)
    const allUrls = Object.values(REPO_URLS).flat()
    const results = await Promise.allSettled(
      allUrls.map(async (url) => {
        const response = await fetchImpl(url, {
          redirect: 'follow',
          signal: AbortSignal.timeout(4_000),
        })
        if (!response.ok) return [] as SourceEntry[]
        const data: unknown = JSON.parse(await readUpstreamText(response, MAX_REPO_BYTES))
        return (parseRepoPayload(data) || []).filter((entry) => entry && typeof entry === 'object')
          .slice(0, MAX_REPO_SOURCES)
      }),
    )

    const hosts = new Set<string>()
    for (const result of results) {
      if (result.status !== 'fulfilled') continue
      for (const host of collectHostnames(result.value)) {
        hosts.add(host)
      }
    }

    if (hosts.size === 0) {
      // Registry returned nothing — fall back to last known good set if available
      if (lastGoodHosts && lastGoodHosts.size > 0) {
        console.warn('[source-registry] Registry returned 0 hosts; using last known good allowlist')
        cachedHosts = lastGoodHosts
        cacheExpiresAt = now + CACHE_TTL_MS
        return cachedHosts
      }
      throw new Error('Registry fetch returned no hosts and no fallback is available')
    }

    cachedHosts = hosts
    lastGoodHosts = hosts
    cacheExpiresAt = now + CACHE_TTL_MS
    return hosts
  } catch (err) {
    // On total failure, serve last known good hosts instead of blocking everything
    if (lastGoodHosts && lastGoodHosts.size > 0) {
      console.warn('[source-registry] Registry fetch failed; using last known good allowlist:', err)
      cachedHosts = lastGoodHosts
      cacheExpiresAt = now + CACHE_TTL_MS
      return cachedHosts
    }
    throw err
  }
}

export function registerAllowedProxyHost(hostname: string): void {
  if (!cachedHosts) {
    return
  }

  for (const host of expandAllowedHostVariants(hostname)) {
    cachedHosts.add(host)
  }
}
