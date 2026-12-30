/**
 * Icon resolution helpers for catalogue sources and custom sites.
 * Pure + dependency-free so they can be unit-tested in Node.
 *
 * Candidate order (SourceIcon renders them in this order and falls back to
 * the user's emoji or a letter tile only when every candidate fails):
 *   1. explicit `iconUrl` from the repo manifest (Keiyoushi CDN, Mangayomi icon.png, …)
 *      plus mirrors for repos whose original icon host went away
 *   2. icons derived from a Tachiyomi/Mihon/Aniyomi extension package id
 *      (Keiyoushi, Yūzono, Kohi-den, cuong-tran, SB Extensions CDNs)
 *   3. Google's S2 favicon service for the source host
 *
 * DuckDuckGo's favicon service is deliberately NOT used: it answers missing
 * icons with HTTP 404 + a grey "chevron" placeholder image, which browsers
 * still paint inside <img>, so every iconless source looked broken.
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
const KOHI_SOURCE_CDN = 'https://cdn.jsdelivr.net/gh/Kohi-den/extensions-source@main/src'
const CUONG_ANIYOMI_CDN = 'https://cdn.jsdelivr.net/gh/cuong-tran/aniyomi-extensions@main/src'
const SB_SOURCE_CDN = 'https://cdn.jsdelivr.net/gh/salmanbappi/sb-extensions-source@master/src'
const ANIYOMI_ICON_CDN = 'https://raw.githubusercontent.com/yuzono/anime-repo/repo/icon'
const TACH_ICON_CDN = 'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/icon'
const LAUNCHER_ICON = 'res/mipmap-xxxhdpi/ic_launcher.png'

/**
 * Mirrors for explicit icon URLs whose original repository disappeared.
 * The Mangayomi extension repo moved to `mangayomi-forked/mangayomi-extensions`;
 * a few of its icons live in the fork's `.unused/` archive.
 */
const ICON_URL_MIRRORS: ReadonlyArray<{ prefix: string; mirror: string }> = [
  {
    prefix: 'https://raw.githubusercontent.com/m2k3a/mangayomi-extensions/',
    mirror: 'https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/',
  },
  {
    prefix: 'https://raw.githubusercontent.com/entityJY/mangayomi-extensions-eJ/',
    mirror: 'https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/',
  },
  // Manifest URLs point at a deleted branch name; the icons live on `main`.
  {
    prefix: 'https://raw.githubusercontent.com/gato404/kegareta-sauces/bbranchNamee/',
    mirror: 'https://raw.githubusercontent.com/gato404/kegareta-sauces/main/',
  },
]

/**
 * Extra fallbacks for an explicit icon URL: mirrors for repositories that
 * vanished and an http→https upgrade for legacy manifest icons. Only URLs that
 * pass `normalizeIconUrl` (absolute https) are emitted.
 */
export function getIconUrlFallbacks(iconUrl?: string | null): string[] {
  const out: string[] = []
  const push = (candidate: string | null) => {
    if (candidate && !out.includes(candidate)) out.push(candidate)
  }
  const raw = (iconUrl || '').trim()
  if (/^http:\/\//i.test(raw)) push(normalizeIconUrl(raw.replace(/^http:/i, 'https:')))
  const url = normalizeIconUrl(raw)
  if (!url) return out
  for (const entry of ICON_URL_MIRRORS) {
    if (!url.startsWith(entry.prefix)) continue
    const rest = url.slice(entry.prefix.length)
    push(`${entry.mirror}${rest}`)
    // Some fork icons were moved into `<branch>/.unused/dart/...`.
    const archived = /^(main|master)\/dart\//.exec(rest)
    if (archived) push(`${entry.mirror}${rest.replace(/^(main|master)\//, '$1/.unused/')}`)
  }
  return out
}

/**
 * Icon candidates derived from an extension package id:
 * - `eu.kanade.tachiyomi.extension.<lang>.<slug>` → Keiyoushi source tree on jsDelivr
 *   (matches ~96% of the official manifest), plus the tach-extension repo, the
 *   Aniyomi-namespaced variant and the Kohi-den / cuong-tran / SB Extensions forks.
 * - `eu.kanade.tachiyomi.animeextension.<lang>.<slug>` → Yūzono anime-repo icons,
 *   then the Kohi-den / cuong-tran / SB Extensions fork trees (which carry most of
 *   the extensions missing from Yūzono's icon set).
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
    const [, lang, slug] = anime
    push(`${ANIYOMI_ICON_CDN}/${value}.png`)
    push(`${KOHI_SOURCE_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    push(`${CUONG_ANIYOMI_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    push(`${SB_SOURCE_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    if (lang.toLowerCase() !== 'en') push(`${SB_SOURCE_CDN}/en/${slug}/${LAUNCHER_ICON}`)
    return out
  }

  const manga = /^eu\.kanade\.tachiyomi\.extension\.([a-z0-9_-]+)\.([a-z0-9_-]+)$/i.exec(value)
  if (manga) {
    const [, lang, slug] = manga
    push(`${KEIYOUSHI_SOURCE_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    push(`${TACH_ICON_CDN}/${value}.png`)
    push(`${ANIYOMI_ICON_CDN}/${value.replace('.tachiyomi.extension.', '.tachiyomi.animeextension.')}.png`)
    push(`${KOHI_SOURCE_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    push(`${CUONG_ANIYOMI_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    push(`${SB_SOURCE_CDN}/${lang}/${slug}/${LAUNCHER_ICON}`)
    if (lang.toLowerCase() !== 'en') push(`${SB_SOURCE_CDN}/en/${slug}/${LAUNCHER_ICON}`)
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

/**
 * Favicon service URLs for a host, sharpest first. Google's S2 endpoint 404s
 * (with a tiny 16px globe that fails the min-size check) when a site has no
 * icon, so the chain safely falls through to the emoji / monogram.
 */
export function getFaviconUrls(host?: string | null): string[] {
  const clean = (host || '').trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!isLookupableHost(clean)) return []
  const encoded = encodeURIComponent(clean)
  return [`https://www.google.com/s2/favicons?domain=${encoded}&sz=128`]
}

/** Ordered, de-duplicated list of image URLs to try for a source/site icon. */
export function getIconCandidates(input: IconCandidateInput): string[] {
  const out: string[] = []
  const push = (url: string | null) => {
    if (url && !out.includes(url)) out.push(url)
  }
  push(normalizeIconUrl(input.iconUrl))
  for (const url of getIconUrlFallbacks(input.iconUrl)) push(url)
  for (const url of getPkgIconUrls(input.pkg)) push(url)
  const host = (input.host && input.host.trim().toLowerCase()) || hostnameOf(input.url)
  for (const url of getFaviconUrls(host)) push(url)
  return out
}

/** Shared icon-tile size ladder (20 chip · 42 row · 44 card · 64 hero). */
export const SITE_ICON_SIZES = {
  chip: 20,
  row: 42,
  card: 44,
  hero: 64,
} as const

/** Favicons smaller than this look blurry when upscaled, so fall through. */
export const MIN_ICON_DIMENSION = 32

/** True when an image is too small to render crisply as a tile icon. */
export function isLowResolutionIcon(naturalWidth: number): boolean {
  return Number.isFinite(naturalWidth) && naturalWidth > 0 && naturalWidth < MIN_ICON_DIMENSION
}

/** Tile corner radius: ~24% of the size, clamped to 8–24px. */
export function siteIconRadius(size: number): number {
  if (!Number.isFinite(size) || size <= 0) return 8
  return Math.min(24, Math.max(8, Math.round(size * 0.24)))
}

/** True for the Google S2 / DuckDuckGo favicon candidates (contain, inset). */
export function isFaviconUrl(url?: string | null): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    if ((host === 'www.google.com' || host === 'google.com') && parsed.pathname.startsWith('/s2/favicons')) {
      return true
    }
    return host === 'icons.duckduckgo.com'
  } catch {
    return false
  }
}

const MONOGRAM_PALETTE = [
  '#818cf8', // indigo
  '#38bdf8', // sky
  '#34d399', // emerald
  '#fbbf24', // amber
  '#fb7185', // rose
  '#a78bfa', // violet
  '#f472b6', // pink
  '#2dd4bf', // teal
  '#fb923c', // orange
  '#a3e635', // lime
] as const

/** 14% alpha suffix appended to the monogram hex colour for the tile fill. */
const MONOGRAM_BG_ALPHA = '24'

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** Deterministic monogram colours for a source (stable across sessions). */
export function monogramPaletteFor(seed: string): { foreground: string; background: string } {
  const key = (seed || '?').trim().toLowerCase() || '?'
  const foreground = MONOGRAM_PALETTE[hashSeed(key) % MONOGRAM_PALETTE.length]
  return { foreground, background: `${foreground}${MONOGRAM_BG_ALPHA}` }
}

export interface CoverPalette {
  /** Three gradient stops from light to deep. */
  from: string
  via: string
  to: string
  /** Soft glow colour behind the icon tile. */
  glow: string
}

const COVER_PALETTES: readonly CoverPalette[] = [
  { from: '#2b3f8f', via: '#1b2452', to: '#090b18', glow: '#7ea0ff' },
  { from: '#5a2a6e', via: '#341b52', to: '#100920', glow: '#d09aff' },
  { from: '#0f4a56', via: '#0c2f3c', to: '#061116', glow: '#6fe3f2' },
  { from: '#6b3218', via: '#402012', to: '#150a06', glow: '#ffb36b' },
  { from: '#5b1f3f', via: '#35122a', to: '#140710', glow: '#ff8fc6' },
  { from: '#2f4b1e', via: '#1c2e15', to: '#090f07', glow: '#a7e56f' },
  { from: '#4d2d6b', via: '#2a1b4a', to: '#0d091a', glow: '#b99bff' },
  { from: '#1d3b66', via: '#14264a', to: '#070d1a', glow: '#7cc4ff' },
  { from: '#6a1e2c', via: '#3c1320', to: '#150709', glow: '#ff8c98' },
  { from: '#33525a', via: '#1e3238', to: '#081012', glow: '#8fe4ee' },
]

/** Deterministic three-stop Cover Field gradient palette for a source/site. */
export function coverPaletteFor(seed: string): CoverPalette {
  const key = (seed || '?').trim().toLowerCase() || '?'
  return COVER_PALETTES[hashSeed(key) % COVER_PALETTES.length]
}

const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u

/** Two-letter monogram for multi-word names, otherwise the first two glyphs. */
export function monogramFor(name: string): string {
  const words = (name || '').trim().split(/[\s._\-/]+/).filter((word) => LETTER_OR_NUMBER.test(word))
  const firstLetter = (word: string) => Array.from(word).find((char) => LETTER_OR_NUMBER.test(char)) ?? ''
  if (words.length >= 2) {
    return `${firstLetter(words[0])}${firstLetter(words[1])}`.toUpperCase() || '?'
  }
  const letters = Array.from((name || '').trim()).filter((char) => LETTER_OR_NUMBER.test(char))
  return letters.slice(0, 2).join('').toUpperCase() || '?'
}
