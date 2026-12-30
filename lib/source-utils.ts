import type { Source } from './types.ts'
import { isPrivateAddress } from './net.ts'
import { normalizeIconUrl } from './site-icon.ts'
import { sanitizeSiteEmoji } from './custom-sites.ts'

/** Strips upstream prefix noise from display names. */
export function cleanSourceName(name: string): string {
  return name.replace(/Tachiyomi: |Aniyomi: /g, '')
}

interface SourceUrlEntry {
  baseUrl?: string
}

interface SourceUrlCandidate {
  baseUrl?: string
  sources?: SourceUrlEntry[]
}

function extractUrlCandidates(rawUrl?: string): string[] {
  if (typeof rawUrl !== 'string' || !rawUrl) {
    return []
  }

  return rawUrl
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
}

export function getValidSourceUrl(source: SourceUrlCandidate): string | null {
  const candidates = [
    ...(Array.isArray(source.sources)
      ? source.sources.flatMap((entry) => extractUrlCandidates(entry?.baseUrl))
      : []),
    ...extractUrlCandidates(source.baseUrl),
  ]

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate)
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        continue
      }

      if (parsed.username || parsed.password || isPrivateAddress(parsed.hostname)) {
        continue
      }

      return parsed.toString()
    } catch {
      continue
    }
  }

  return null
}

export function sanitizeSource(source: Source): Source | null {
  const validUrl = getValidSourceUrl(source)
  if (!validUrl) {
    return null
  }

  const sanitizedSources = source.sources?.length
    ? [{ baseUrl: validUrl }]
    : undefined

  const sanitized: Source = {
    ...source,
    baseUrl: validUrl,
    sources: sanitizedSources,
  }
  const iconUrl = normalizeIconUrl(source.iconUrl)
  if (iconUrl) sanitized.iconUrl = iconUrl
  else delete sanitized.iconUrl
  const emoji = sanitizeSiteEmoji(source.emoji)
  if (emoji) sanitized.emoji = emoji
  else delete sanitized.emoji
  return sanitized
}

export function sanitizeSources(sources: Source[]): Source[] {
  return sources
    .map((source) => sanitizeSource(source))
    .filter((source): source is Source => Boolean(source))
}

/** Validates and deduplicates a merged source list (first URL wins). */
export function normalizeSources(sources: Source[]): Source[] {
  const seen = new Set<string>()
  const output: Source[] = []

  for (const source of sources) {
    if (!source || typeof source.name !== 'string') continue
    const url = getValidSourceUrl(source)
    if (!url || seen.has(url)) continue
    seen.add(url)
    output.push(source)
  }

  return output
}
