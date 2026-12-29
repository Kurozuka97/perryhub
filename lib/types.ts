export type Tab = 'manga' | 'anime' | 'alternative'

export interface Source {
  name: string
  lang: string
  nsfw: number
  pkg?: string
  version?: string
  /** Icon URL supplied by the repo manifest (https only). */
  iconUrl?: string
  /** User-chosen glyph for custom sites — shown instead of the favicon. */
  emoji?: string
  sources?: Array<{ baseUrl: string }>
  baseUrl?: string
}

export interface BookmarkedSource {
  url: string
  name: string
  lang: string
  nsfw: number
  pkg?: string
  iconUrl?: string
  emoji?: string
  addedAt: string
}

export interface RecentSource {
  url: string
  name: string
  lang: string
  nsfw: number
  pkg?: string
  iconUrl?: string
  emoji?: string
  visitedAt: string
  /** How many times this source was opened (for “resumed N times”). */
  visits?: number
  /** Optional user progress note, e.g. "Ch. 42" or "S2 E5". */
  note?: string
}

/** A website saved by the user under “My Sites”. */
export interface CustomSite {
  id: string
  name: string
  /** Normalized absolute http(s) URL. */
  url: string
  /** Optional glyph shown instead of the auto-resolved favicon. */
  emoji?: string
  /** Hidden while the “Show 18+ sources” setting is off. */
  nsfw?: boolean
  addedAt: string
}

export type AccentId = 'teal' | 'orange' | 'violet'

export const ACCENT_OPTIONS: { id: AccentId; label: string; color: string }[] = [
  { id: 'teal', label: 'Teal', color: '#00c9c9' },
  { id: 'orange', label: 'Orange', color: '#ff8c42' },
  { id: 'violet', label: 'Violet', color: '#a78bfa' },
]

export interface UserSettings {
  showNSFW: boolean
  prefLang: string
  dnsProvider: string
  bookmarks: BookmarkedSource[]
  recents: RecentSource[]
  /** UI chrome accent (buttons, highlights). Per-section colors stay fixed. */
  accent?: AccentId
  /** True-black background for OLED screens. */
  amoled?: boolean
  /** Saved IPTV stream URLs. */
  iptvFavorites?: string[]
  /** Prefer opening sources in a new browser tab instead of embedded. */
  preferExternal?: boolean
  /** User-added websites shown under “My Sites” (synced with the account). */
  customSites?: CustomSite[]
  updatedAt?: string
}

/** Shared tab metadata — single source of truth for labels and colours. */
export const TAB_META = {
  manga: { label: 'Manga', shortLabel: 'Manga', color: '#ff8c42' },
  anime: { label: 'Anime', shortLabel: 'Anime', color: '#00c9c9' },
  alternative: { label: 'Alternative', shortLabel: 'Alt', color: '#a78bfa' },
  mysites: { label: 'My Sites', shortLabel: 'Mine', color: '#f472b6' },
  iptv: { label: 'IPTV', shortLabel: 'IPTV', color: '#00ff88' },
  bookmarks: { label: 'Bookmarks', shortLabel: 'Bookmarks', color: '#ffb020' },
} as const

export type VaultTab = keyof typeof TAB_META

export const REPO_TABS: Tab[] = ['manga', 'anime', 'alternative']

export const VAULT_TABS: VaultTab[] = ['manga', 'anime', 'alternative', 'mysites', 'iptv', 'bookmarks']

export const QUICK_ACCESS_TABS: VaultTab[] = ['manga', 'anime', 'alternative', 'iptv']

export const DNS_OPTIONS = [
  { label: 'Direct', value: 'none' },
  { label: 'Google', value: 'https://dns.google/resolve' },
  { label: 'Cloudflare', value: 'https://cloudflare-dns.com/dns-query' },
  { label: 'Quad9', value: 'https://dns.quad9.net/dns-query' },
  { label: 'Mullvad', value: 'https://doh.mullvad.net/dns-query' },
  { label: 'AdGuard', value: 'https://dns.adguard-dns.com/dns-query' },
  { label: 'NextDNS', value: 'https://dns.nextdns.io' },
  { label: 'Control D', value: 'https://doh.controld.com/freedns' },
  { label: 'OpenDNS', value: 'https://doh.opendns.com/dns-query' },
  { label: 'AliDNS', value: 'https://dns.alidns.com/resolve' },
]

export const REPO_URLS: Record<Tab, string[]> = {
  manga: [
    // Keiyoushi publishes an extension-manifest object (see lib/repo-parser.ts);
    // it carries ~1.9k sources with their own CDN icon URLs.
    'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json',
    'https://raw.githubusercontent.com/yuzono/manga-repo/repo/index.min.json',
    'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/index.min.json',
    'https://raw.githubusercontent.com/Swakshan/mangayomi-swak-extensions/refs/heads/main/index.json',
    'https://raw.githubusercontent.com/Schnitzel5/sugoi-modules/refs/heads/main/index.json',
    'https://raw.githubusercontent.com/gato404/kegareta-sauces/refs/heads/main/index.json',
  ],
  anime: [
    'https://raw.githubusercontent.com/Kurozuka97/Anime-Repo/refs/heads/main/Anime.json',
    'https://raw.githubusercontent.com/yuzono/anime-repo/repo/index.min.json',
    'https://raw.githubusercontent.com/Secozzi/aniyomi-extensions/refs/heads/repo/index.min.json',
    'https://raw.githubusercontent.com/Swakshan/mangayomi-swak-extensions/refs/heads/main/anime_index.json',
    'https://raw.githubusercontent.com/Schnitzel5/sugoi-modules/refs/heads/main/anime_index.json',
    'https://raw.githubusercontent.com/gato404/kegareta-sauces/refs/heads/main/anime_index.json',
  ],
  alternative: [
    'https://raw.githubusercontent.com/Kurozuka97/Anime-Repo/refs/heads/main/Alternative.json',
    'https://raw.githubusercontent.com/Swakshan/mangayomi-swak-extensions/refs/heads/main/novel_index.json',
    'https://raw.githubusercontent.com/Schnitzel5/sugoi-modules/refs/heads/main/novel_index.json',
  ],
}

export interface Channel {
  name: string
  url: string
  logo?: string
  group?: string
  country?: string
  language?: string
  source?: string
}
