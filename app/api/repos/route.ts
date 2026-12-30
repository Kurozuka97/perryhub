import { NextResponse } from 'next/server'
import { REPO_TABS, REPO_URLS, Tab, Source } from '@/lib/types'
import { normalizeSources } from '@/lib/source-utils'
import { parseRepoPayload } from '@/lib/repo-parser'
import { MAX_REPO_BYTES, MAX_REPO_SOURCES, readUpstreamText } from '@/lib/server/upstream-body'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RepoData = Record<Tab, Source[]>

const CACHE_TTL_MS = 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 8_000

let cached: { data: RepoData; expiresAt: number } | null = null
let inFlight: Promise<RepoData> | null = null

async function fetchGroup(urls: string[]): Promise<Source[] | null> {
  const results = await Promise.allSettled(
    urls.map(async (url) => {
      const res = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data: unknown = JSON.parse(await readUpstreamText(res, MAX_REPO_BYTES))
      const sources = parseRepoPayload(data)
      if (!sources) throw new Error('Unrecognised repo payload')
      return sources.slice(0, MAX_REPO_SOURCES)
    }),
  )
  const successful = results.filter((r): r is PromiseFulfilledResult<Source[]> => r.status === 'fulfilled')
  return successful.length ? successful.flatMap((r) => r.value).slice(0, MAX_REPO_SOURCES) : null
}

async function loadRepos(): Promise<RepoData> {
  const entries = await Promise.all(
    REPO_TABS.map(async (tab) => {
      const merged = await fetchGroup(REPO_URLS[tab] || [])
      return [tab, merged] as const
    }),
  )

  if (entries.every(([, sources]) => sources === null)) throw new Error('All repository sources failed')
  return Object.fromEntries(entries.map(([tab, sources]) => [
    tab, sources ? normalizeSources(sources) : cached?.data[tab] ?? [],
  ])) as RepoData
}

export async function GET() {
  const now = Date.now()
  if (!cached || now >= cached.expiresAt) {
    if (!inFlight) {
      inFlight = loadRepos()
        .then((data) => {
          cached = { data, expiresAt: Date.now() + CACHE_TTL_MS }
          return data
        })
        .finally(() => {
          inFlight = null
        })
    }
    try {
      await inFlight
    } catch {
      // fall through — served from stale cache below if available
    }
  }

  if (!cached) {
    return NextResponse.json(
      { error: 'Failed to load repositories' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json(cached.data, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
