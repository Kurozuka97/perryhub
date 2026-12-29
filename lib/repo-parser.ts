/**
 * Parses upstream source-repo payloads into flat Source lists.
 *
 * Legacy repos (Mangayomi, SuGoi, Kegareta, Aniyomi forks, …) return a JSON
 * array. Keiyoushi moved their published index to an extension-manifest
 * object (`{ extensionList: { extensions: [...] } }`) where each extension
 * carries its own `resources.iconUrl` and per-language `sources[].homeUrl`.
 * This module accepts both shapes; `normalizeSources` de-duplicates afterwards.
 */

import type { Source } from './types.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function httpsUrl(value: unknown): string | undefined {
  const raw = text(value)
  if (!raw) return undefined
  try {
    return new URL(raw).protocol === 'https:' ? raw : undefined
  } catch {
    return undefined
  }
}

function parseExtensionManifest(data: Record<string, unknown>): Source[] | null {
  const list = isRecord(data.extensionList) ? data.extensionList.extensions : null
  if (!Array.isArray(list)) return null

  const out: Source[] = []
  for (const entry of list) {
    if (!isRecord(entry)) continue
    const pkg = text(entry.packageName) || undefined
    const version = text(entry.versionName) || undefined
    const iconUrl = isRecord(entry.resources) ? httpsUrl(entry.resources.iconUrl) : undefined
    // Only extensions flagged NSFW-only are hidden behind Show 18+; "mixed"
    // extensions (e.g. MangaDex) carry plenty of safe sources too.
    const nsfw = entry.contentWarning === 'CONTENT_WARNING_NSFW' ? 1 : 0
    const extensionName = text(entry.name)
    const sources = Array.isArray(entry.sources) ? entry.sources : []

    for (const raw of sources) {
      if (!isRecord(raw)) continue
      const baseUrl = text(raw.homeUrl)
      if (!baseUrl) continue
      const source: Source = {
        name: text(raw.name) || extensionName || baseUrl,
        lang: text(raw.language) || 'all',
        nsfw,
        baseUrl,
      }
      if (pkg) source.pkg = pkg
      if (version) source.version = version
      if (iconUrl) source.iconUrl = iconUrl
      out.push(source)
    }
  }
  return out
}

/**
 * Returns the raw sources from a repo payload (legacy array or manifest
 * object), or null when the payload is not a recognised repo shape.
 */
export function parseRepoPayload(data: unknown): Source[] | null {
  if (Array.isArray(data)) return data as Source[]
  if (isRecord(data)) return parseExtensionManifest(data)
  return null
}
