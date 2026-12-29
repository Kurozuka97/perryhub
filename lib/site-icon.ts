/**
 * Icon resolution helpers for catalogue sources and custom sites.
 * Pure + dependency-free so they can be unit-tested in Node.
 *
 * Candidate order (SourceIcon renders them in this order and falls back to
 * the user's emoji or a letter tile only when every candidate fails):
 *   1. explicit `iconUrl` from the repo manifest (Keiyoushi CDN, Mangayomi icon.png, …)
 *   2. icons derived from a Tachiyomi/Mihon/Aniyomi extension package id
 *   3. favicon services for the source host (Google S2 → DuckDuckGo)
 */

export interface IconCandidateInput {
  /** Icon URL supplied by a repo manifest (highest priority). */
  iconUrl?: string | null
  /** Extension package id (icons can be derived from it). */
  pkg?: string | null
  /** Page URL used to derive favicon candidates. */
  url?: string | null
  /** Explicit hostname override for favicon lookups. */
  host?: string | null
}

const KEIYOUSHI_SOURCE_CDN = 'https://cdn.jsdelivr.net/gh/keiyoushi/extensions-source@main/src'
const ANIYOMI_ICON_CDN = 'https://raw.githubusercontent.com/yuzono/anime-repo/repo/icon'
const TACH_ICON_CDN = 'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/icon'

/**
 * Icon candidates derived from an extension package id:
 * - `eu.kanade.tachiyomi.extension.<lang>.<slug>` → Keiyoushi source tree on jsDelivr
 *   (matches ~96% of the official manifest), plus the tach-extension repo and
 *   the Aniyomi-namespaced variant.
 * - `eu.kanade.tachiyomi.animeextension.<lang>.<slug>` → Yūzono anime-repo icons
 *   (covers ~70% of anime extensions; the rest fall through to favicons).
 */
export function getPkgIconUrls(pkg?: string | null): string[] {
  const value = (pkg || '').trim()
  if (!value || value.length > 200) return []
  const out: string[] = []
  const push = (url: string) => {
    if (!out.includes(url)) out.push(url)
  }

  const anime = /^eu\.kanade\.tachiyomi\.animeextension\.([a-z0-9_-]+)\.([a-z0-9_-]+)$/i.exec(value)
  if (anime) {
    push(`${ANIYOMI_ICON_CDN}/${value}.png`)
    return out
  }

  const manga = /^eu\.kanade\.tachiyomi\.extension\.([a-z0-9_-]+)\.([a-z0-9_-]+)$/i.exec(value)
  if (manga) {
    const [, lang, slug] = manga
    push(`${KEIYOUSHI_SOURCE_CDN}/${lang}/${slug}/res/mipmap-xxxhdpi/ic_launcher.png`)
    push(`${TACH_ICON_CDN}/${value}.png`)
    push(`${ANIYOMI_ICON_CDN}/${value.replace('.tachiyomi.extension.', '.tachiyomi.animeextension.')}.png`)
  }
  return out
}

/** Accepts only absolute https URLs (CSP allows https images only). */
export function normalizeIconUrl(raw?: string | null): string | null {
  if (!raw) return null
  const value = raw.trim()
  if (!value || value.length > 2048) return null
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

/** Lowercased hostname of an http(s) URL, or null. */
export function hostnameOf(url?: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.hostname.toLowerCase() || null
  } catch {
    return null
  }
}

function isLookupableHost(host: string): boolean {
  if (!host || host.length > 253) return false
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
  // Require a dot (domain or IPv4 literal) or an IPv6 literal.
  return host.includes('.') || host.includes(':')
}

/** Favicon service URLs for a host, sharpest first. Both 404 when no icon exists. */
export function getFaviconUrls(host?: string | null): string[] {
  const clean = (host || '').trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!isLookupableHost(clean)) return []
  const encoded = encodeURIComponent(clean)
  return [
    `https://www.google.com/s2/favicons?domain=${encoded}&sz=128`,
    `https://icons.duckduckgo.com/ip3/${encoded}.ico`,
  ]
}

/** Ordered, de-duplicated list of image URLs to try for a source/site icon. */
export function getIconCandidates(input: IconCandidateInput): string[] {
  const out: string[] = []
  const push = (url: string | null) => {
    if (url && !out.includes(url)) out.push(url)
  }
  push(normalizeIconUrl(input.iconUrl))
  for (const url of getPkgIconUrls(input.pkg)) push(url)
  const host = (input.host && input.host.trim().toLowerCase()) || hostnameOf(input.url)
  for (const url of getFaviconUrls(host)) push(url)
  return out
}
