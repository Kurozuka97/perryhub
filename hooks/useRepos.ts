'use client'
import { useCallback, useEffect, useState } from 'react'
import { Tab, Source, REPO_URLS, REPO_TABS } from '@/lib/types'
import { normalizeSources } from '@/lib/source-utils'
import { parseRepoPayload } from '@/lib/repo-parser'
import { readCache, writeCache } from '@/lib/idb-cache'

type RepoData = Record<Tab, Source[]>

// v2: Keiyoushi manifest parsing + per-source iconUrl support.
const CACHE_KEY = 'repos_cache_v2'
const CACHE_TTL = 1000 * 60 * 60 // 1 hour

const EMPTY_REPOS: RepoData = { manga: [], anime: [], alternative: [] }

function normalizeRepoData(input: Partial<RepoData> | null | undefined): RepoData {
  const data = {} as RepoData
  for (const tab of REPO_TABS) {
    data[tab] = normalizeSources(Array.isArray(input?.[tab]) ? input![tab]! : [])
  }
  return data
}

/** Legacy direct-from-GitHub fallback if the /api/repos aggregate is down. */
async function fetchDirect(): Promise<RepoData> {
  const entries = await Promise.all(
    REPO_TABS.map(async (tab) => {
      const results = await Promise.allSettled(
        (REPO_URLS[tab] || []).map(async (url) => {
          const res = await fetch(url)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const data = await res.json()
          const sources = parseRepoPayload(data)
          if (!sources) throw new Error('Unrecognised repo payload')
          return sources
        }),
      )
      const merged = results
        .filter((r): r is PromiseFulfilledResult<Source[]> => r.status === 'fulfilled')
        .flatMap((r) => r.value)
      return [tab, normalizeSources(merged)] as [Tab, Source[]]
    }),
  )
  return Object.fromEntries(entries) as RepoData
}

async function loadFromNetwork(signal?: AbortSignal): Promise<RepoData> {
  try {
    const res = await fetch('/api/repos', { signal, cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const raw = (await res.json()) as Partial<RepoData>
    const data = normalizeRepoData(raw)
    // Don't cache an empty result (e.g. upstream outage on first boot).
    if (data.manga.length + data.anime.length + data.alternative.length > 0) {
      void writeCache(CACHE_KEY, data)
    }
    return data
  } catch (error) {
    if (signal?.aborted) throw error
    const data = await fetchDirect()
    if (data.manga.length + data.anime.length + data.alternative.length > 0) {
      void writeCache(CACHE_KEY, data)
    }
    return data
  }
}

export function useRepos() {
  const [repos, setRepos] = useState<RepoData>(EMPTY_REPOS)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    async function fetchAll() {
      const cached = await readCache<RepoData>(CACHE_KEY, CACHE_TTL)
      if (cached && !cancelled) {
        const normalized = normalizeRepoData(cached)
        if (normalized.manga.length + normalized.anime.length + normalized.alternative.length > 0) {
          setRepos(normalized)
          setLoading(false)
          return
        }
      }

      try {
        const data = await loadFromNetwork(controller.signal)
        if (cancelled) return
        setRepos(data)
      } catch {
        // Both paths failed — leave the empty list; next visit retries.
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchAll()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [])

  /** Force a fresh network load (used by pull-to-refresh). */
  const refresh = useCallback(async () => {
    try {
      const data = await loadFromNetwork()
      setRepos(data)
      setLoading(false)
    } catch {
      // keep whatever we have
    }
  }, [])

  return { repos, loading, refresh }
}
