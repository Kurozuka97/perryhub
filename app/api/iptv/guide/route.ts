import { NextResponse } from 'next/server'
import type { ChannelGuide } from '@/lib/iptv-guide'
import { readUpstreamText } from '@/lib/server/upstream-body'
import { parseXmlTv } from '@/lib/server/xmltv'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const GUIDE_URL = 'https://i.mjh.nz/PlutoTV/us.xml'
const REFRESH_MS = 15 * 60_000
const MAX_GUIDE_BYTES = 20 * 1024 * 1024
let cached: { data: ChannelGuide; fetchedAt: number } | undefined
let inFlight: Promise<void> | undefined

async function loadGuide() {
  const response = await fetch(GUIDE_URL, { cache: 'no-store', signal: AbortSignal.timeout(12_000) })
  if (!response.ok) throw new Error(`Guide HTTP ${response.status}`)
  const xml = await readUpstreamText(response, MAX_GUIDE_BYTES)
  const fetchedAt = Date.now()
  cached = { data: parseXmlTv(xml, fetchedAt), fetchedAt }
}

export async function GET() {
  if (!cached || Date.now() - cached.fetchedAt >= REFRESH_MS) {
    inFlight ??= loadGuide().finally(() => { inFlight = undefined })
    try {
      await inFlight
    } catch {
      // Keep recent listings during temporary upstream outages.
    }
  }

  if (!cached || Date.now() - cached.fetchedAt >= 3 * 60 * 60_000) {
    return NextResponse.json({ error: 'Programme guide unavailable' }, {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    })
  }

  return NextResponse.json(cached.data, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300' },
  })
}
