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

export type AccentId = 'blue' | 'tangerine' | 'lilac' | 'mint' | 'rose' | 'aqua'

/** Preset id or a user-picked #RRGGBB colour. */
export type AccentValue = AccentId | `#${string}`

export const ACCENT_OPTIONS: { id: AccentId; label: string; color: string; ink: string }[] = [
  { id: 'blue', label: 'Perry Blue', color: '#5B8CFF', ink: '#060812' },
  { id: 'tangerine', label: 'Tangerine', color: '#FF9F0A', ink: '#140b00' },
  { id: 'lilac', label: 'Lilac', color: '#B58CFF', ink: '#0b0614' },
  { id: 'mint', label: 'Mint', color: '#30D158', ink: '#04130a' },
  { id: 'rose', label: 'Rose', color: '#FF6B9D', ink: '#1a0610' },
  { id: 'aqua', label: 'Aqua', color: '#3DD6E8', ink: '#031418' },
]

export const DEFAULT_ACCENT: AccentId = 'blue'

/** Old accent ids accepted on read and mapped to the current palette. */
export const LEGACY_ACCENT_IDS: Record<string, AccentId> = {
  teal: 'blue',
  orange: 'tangerine',
  violet: 'lilac',
}

/** Maps current and legacy accent ids to a safe preset id. */
export function normalizeAccentId(value?: string | null): AccentId {
  const raw = (value || '').trim()
  if (raw && ACCENT_OPTIONS.some((option) => option.id === raw)) return raw as AccentId
  return Object.prototype.hasOwnProperty.call(LEGACY_ACCENT_IDS, raw)
    ? LEGACY_ACCENT_IDS[raw]
    : DEFAULT_ACCENT
}

export interface UserSettings {
  showNSFW: boolean
  prefLang: string
  bookmarks: BookmarkedSource[]
  recents: RecentSource[]
  /** UI accent: a preset id or a custom #RRGGBB colour. */
  accent?: AccentValue
  /** True-black background for OLED screens. */
  amoled?: boolean
  /** Profile icon: `preset:<id>` or an uploaded `data:image/...` URL. */
  avatar?: string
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
  manga: { label: 'Manga', shortLabel: 'Manga', color: '#FF9F0A' },
  anime: { label: 'Anime', shortLabel: 'Anime', color: '#5B8CFF' },
  alternative: { label: 'Alt', shortLabel: 'Alt', color: '#B58CFF' },
  mysites: { label: 'My Sites', shortLabel: 'Mine', color: '#FF6B9D' },
  iptv: { label: 'IPTV', shortLabel: 'IPTV', color: '#30D158' },
  bookmarks: { label: 'Bookmarks', shortLabel: 'Saved', color: '#FFD60A' },
} as const

export type LibraryTab = keyof typeof TAB_META

/** Where the persistent dock / desktop capsule can take you. */
export type Destination = 'home' | LibraryTab

export const REPO_TABS: Tab[] = ['manga', 'anime', 'alternative']

export const LIBRARY_TABS: LibraryTab[] = ['manga', 'anime', 'alternative', 'mysites', 'iptv', 'bookmarks']

export const QUICK_ACCESS_TABS: LibraryTab[] = ['manga', 'anime', 'alternative', 'iptv']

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
    'https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/main/index.json',
  ],
  anime: [
    'https://raw.githubusercontent.com/Kurozuka97/Anime-Repo/refs/heads/main/Anime.json',
    'https://raw.githubusercontent.com/yuzono/anime-repo/repo/index.min.json',
    'https://raw.githubusercontent.com/Secozzi/aniyomi-extensions/refs/heads/repo/index.min.json',
    'https://raw.githubusercontent.com/Swakshan/mangayomi-swak-extensions/refs/heads/main/anime_index.json',
    'https://raw.githubusercontent.com/Schnitzel5/sugoi-modules/refs/heads/main/anime_index.json',
    'https://raw.githubusercontent.com/gato404/kegareta-sauces/refs/heads/main/anime_index.json',
    'https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/main/anime_index.json',
  ],
  alternative: [
    'https://raw.githubusercontent.com/Kurozuka97/Anime-Repo/refs/heads/main/Alternative.json',
    'https://raw.githubusercontent.com/Swakshan/mangayomi-swak-extensions/refs/heads/main/novel_index.json',
    'https://raw.githubusercontent.com/Schnitzel5/sugoi-modules/refs/heads/main/novel_index.json',
    'https://raw.githubusercontent.com/Mallyd11/mangayomi-anime-extensions/main/novel_index.json',
  ],
}

export interface Channel {
  name: string
  url: string
  guideId?: string
  logo?: string
  group?: string
  country?: string
  language?: string
  source?: string
}
