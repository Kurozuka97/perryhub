'use client'
import { useEffect, useState } from 'react'
import { Channel } from '@/lib/types'
import { UNIQUE_IPTV_SOURCES } from '@/lib/iptv-sources'
import { parseM3U } from '@/lib/m3u'
import { readCache, writeCache } from '@/lib/idb-cache'

const CACHE_KEY = 'iptv_channels_cache_v1'
const CACHE_TTL = 1000 * 60 * 60 // 1 hour

function dedupe(channels: Channel[]): Channel[] {
  const seen = new Set<string>()
  return channels.filter((channel) => {
    if (!channel.url || seen.has(channel.url)) return false
    seen.add(channel.url)
    return true
  })
}

/** Legacy direct-from-source fallback if the /api/iptv aggregate is down. */
async function fetchDirect(signal?: AbortSignal): Promise<Channel[]> {
  const results = await Promise.allSettled(
    UNIQUE_IPTV_SOURCES.map((source) =>
      fetch(source.url, { signal }).then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return parseM3U(await res.text(), source.label)
      }),
    ),
  )

  const merged: Channel[] = []
  let succeeded = 0
  for (const result of results) {
    if (result.status === 'fulfilled') {
      succeeded += 1
      merged.push(...result.value)
    }
  }
  if (succeeded === 0) throw new Error('All IPTV sources failed')
  return dedupe(merged)
}

export function useIPTV() {
  const [channels, setChannels] = useState<Channel[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    async function fetchAll() {
      const cached = await readCache<Channel[]>(CACHE_KEY, CACHE_TTL)
      if (cached && cached.length > 0) {
        if (!cancelled) {
          setChannels(cached)
          setLoading(false)
        }
        return
      }

      try {
        const res = await fetch('/api/iptv', { signal: controller.signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as Channel[]
        if (!Array.isArray(data)) throw new Error('Invalid channel payload')
        const deduped = dedupe(data)
        if (cancelled) return
        if (deduped.length === 0) {
          setError(true)
        } else {
          writeCache(CACHE_KEY, deduped)
          setChannels(deduped)
        }
      } catch {
        if (cancelled) return
        try {
          const deduped = await fetchDirect(controller.signal)
          if (cancelled) return
          writeCache(CACHE_KEY, deduped)
          setChannels(deduped)
        } catch {
          if (!cancelled) setError(true)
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

  return { channels, loading, error }
}
