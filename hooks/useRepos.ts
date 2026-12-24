'use client'
import { useEffect, useState } from 'react'
import { Tab, Source, REPO_URLS, REPO_TABS } from '@/lib/types'
import { normalizeSources } from '@/lib/source-utils'
import { readCache, writeCache } from '@/lib/idb-cache'

type RepoData = Record<Tab, Source[]>

const CACHE_KEY = 'repos_cache_v1'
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
          if (!Array.isArray(data)) throw new Error('Repo payload is not an array')
          return data as Source[]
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

export function useRepos() {
  const [repos, setRepos] = useState<RepoData>(EMPTY_REPOS)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    async function fetchAll() {
      const cached = await readCache<RepoData>(CACHE_KEY, CACHE_TTL)
      if (cached && !cancelled) {
        setRepos(normalizeRepoData(cached))
        setLoading(false)
        return
      }

      try {
        const res = await fetch('/api/repos', { signal: controller.signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const raw = (await res.json()) as Partial<RepoData>
        const data = normalizeRepoData(raw)
        if (cancelled) return
        writeCache(CACHE_KEY, data)
        setRepos(data)
      } catch {
        if (cancelled) return
        try {
          const data = await fetchDirect()
          if (cancelled) return
          writeCache(CACHE_KEY, data)
          setRepos(data)
        } catch {
          // Both paths failed — leave the empty list; next visit retries.
        }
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

  return { repos, loading }
}
