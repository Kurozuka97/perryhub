import { NextResponse } from 'next/server'
import { Channel } from '@/lib/types'
import { UNIQUE_IPTV_SOURCES } from '@/lib/iptv-sources'
import { parseM3U } from '@/lib/m3u'
import { readUpstreamText } from '@/lib/server/upstream-body'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CACHE_TTL_MS = 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 12_000
const MAX_PLAYLIST_BYTES = 16 * 1024 * 1024
const MAX_CHANNELS = 20_000

let cached: { data: Channel[]; expiresAt: number } | null = null
let inFlight: Promise<Channel[]> | null = null

async function loadChannels(): Promise<Channel[]> {
  const results = await Promise.allSettled(
    UNIQUE_IPTV_SOURCES.map(async (source) => {
      const res = await fetch(source.url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return parseM3U(await readUpstreamText(res, MAX_PLAYLIST_BYTES), source.label).slice(0, MAX_CHANNELS)
    }),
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

  const seen = new Set<string>()
  return merged.filter((channel) => {
    if (!channel.url || seen.has(channel.url)) return false
    seen.add(channel.url)
    return true
  }).slice(0, MAX_CHANNELS)
}

export async function GET() {
  const now = Date.now()
  if (!cached || now >= cached.expiresAt) {
    if (!inFlight) {
      inFlight = loadChannels()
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
      // fall through — stale cache is better than an empty channel list
    }
  }

  if (!cached) {
    return NextResponse.json(
      { error: 'Failed to load channels' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  return NextResponse.json(cached.data, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  })
}
