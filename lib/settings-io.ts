/**
 * Settings backup (export / import) and guest→account merge helpers.
 * Pure module shared by the Settings panel, the auth hook and unit tests.
 */

import type {
  BookmarkedSource,
  CustomSite,
  RecentSource,
  UserSettings,
} from './types.ts'
import { DEFAULT_ACCENT } from './types.ts'
import { normalizeAccent, parseAccent, resolveAccent } from './accent.ts'
import { normalizeIconUrl } from './site-icon.ts'
import { isDefaultAvatar, sanitizeAvatar } from './avatar.ts'
import { normalizeEmbedExternalHosts } from './embed-session.ts'
import {
  MAX_CUSTOM_SITES,
  MAX_CUSTOM_SITE_NAME,
  normalizeCustomSiteUrl,
  sanitizeSiteEmoji,
} from './custom-sites.ts'

export const SETTINGS_EXPORT_APP = 'perry-hub-settings'
export const SETTINGS_EXPORT_VERSION = 1
const MAX_FILE_CHARS = 512 * 1024
const MAX_BOOKMARKS = 2000
const MAX_FAVORITES = 1000
const MAX_RECENTS = 10
const MAX_NOTE_CHARS = 60
const MAX_VISITS = 100_000

export type SettingsPatch = Partial<
  Pick<
    UserSettings,
    | 'showNSFW'
    | 'prefLang'
    | 'bookmarks'
    | 'recents'
    | 'accent'
    | 'amoled'
    | 'avatar'
    | 'iptvFavorites'
    | 'preferExternal'
    | 'embedExternalHosts'
    | 'customSites'
  >
>

export type ParseSettingsResult =
  | { ok: true; settings: SettingsPatch; exportedAt?: string }
  | { ok: false; error: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw || raw.length > 2048) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

function normalizeIsoDate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return fallback
  return new Date(time).toISOString()
}

function normalizeText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function normalizeNsfw(value: unknown): number {
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'number' && Number.isFinite(value)) return value > 0 ? 1 : 0
  return 0
}

function sanitizeBookmarks(input: unknown, now: string): BookmarkedSource[] | undefined {
  if (!Array.isArray(input)) return undefined
  const seen = new Set<string>()
  const out: BookmarkedSource[] = []
  for (const item of input) {
    if (!isRecord(item)) continue
    const url = normalizeHttpUrl(item.url)
    if (!url || seen.has(url)) continue
    seen.add(url)
    const name = normalizeText(item.name, 120) || url
    const entry: BookmarkedSource = {
      url,
      name,
      lang: normalizeText(item.lang, 16),
      nsfw: normalizeNsfw(item.nsfw),
      addedAt: normalizeIsoDate(item.addedAt, now),
    }
    const pkg = normalizeText(item.pkg, 120)
    if (pkg) entry.pkg = pkg
    const iconUrl = normalizeIconUrl(typeof item.iconUrl === 'string' ? item.iconUrl : null)
    if (iconUrl) entry.iconUrl = iconUrl
    const emoji = sanitizeSiteEmoji(item.emoji)
    if (emoji) entry.emoji = emoji
    out.push(entry)
    if (out.length >= MAX_BOOKMARKS) break
  }
  return out
}

function sanitizeRecents(input: unknown, now: string): RecentSource[] | undefined {
  if (!Array.isArray(input)) return undefined
  const seen = new Set<string>()
  const out: RecentSource[] = []
  for (const item of input) {
    if (!isRecord(item)) continue
    const url = normalizeHttpUrl(item.url)
    if (!url || seen.has(url)) continue
    seen.add(url)
    const entry: RecentSource = {
      url,
      name: normalizeText(item.name, 120) || url,
      lang: normalizeText(item.lang, 16),
      nsfw: normalizeNsfw(item.nsfw),
      visitedAt: normalizeIsoDate(item.visitedAt, now),
    }
    const pkg = normalizeText(item.pkg, 120)
    if (pkg) entry.pkg = pkg
    const iconUrl = normalizeIconUrl(typeof item.iconUrl === 'string' ? item.iconUrl : null)
    if (iconUrl) entry.iconUrl = iconUrl
    const emoji = sanitizeSiteEmoji(item.emoji)
    if (emoji) entry.emoji = emoji
    const note = normalizeText(item.note, MAX_NOTE_CHARS)
    if (note) entry.note = note
    const visits = typeof item.visits === 'number' && Number.isFinite(item.visits)
      ? Math.min(MAX_VISITS, Math.max(1, Math.floor(item.visits)))
      : undefined
    if (visits) entry.visits = visits
    out.push(entry)
    if (out.length >= MAX_RECENTS) break
  }
  return out
}

function sanitizeFavorites(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) return undefined
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of input) {
    const url = normalizeHttpUrl(item)
    if (!url || seen.has(url)) continue
    seen.add(url)
    out.push(url)
    if (out.length >= MAX_FAVORITES) break
  }
  return out
}

function hostnameFallback(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '') || url
  } catch {
    return url
  }
}

/** Deterministic id derived from a URL (FNV-1a), used when an id is missing/invalid. */
function stableSiteId(url: string, used: Set<string>): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  const base = `s${(hash >>> 0).toString(36)}`
  let id = base
  let n = 1
  while (used.has(id)) id = `${base}-${n++}`
  used.add(id)
  return id
}

function sanitizeCustomSites(input: unknown, now: string): CustomSite[] | undefined {
  if (!Array.isArray(input)) return undefined
  const seenUrls = new Set<string>()
  const usedIds = new Set<string>()
  const out: CustomSite[] = []
  for (const item of input) {
    if (!isRecord(item)) continue
    const url = normalizeCustomSiteUrl(item.url)
    if (!url || seenUrls.has(url)) continue
    seenUrls.add(url)
    const rawId = normalizeText(item.id, 64)
    let id: string
    if (/^[A-Za-z0-9_-]+$/.test(rawId) && !usedIds.has(rawId)) {
      id = rawId
      usedIds.add(id)
    } else {
      id = stableSiteId(url, usedIds)
    }
    const site: CustomSite = {
      id,
      name: normalizeText(item.name, MAX_CUSTOM_SITE_NAME) || hostnameFallback(url),
      url,
      addedAt: normalizeIsoDate(item.addedAt, now),
    }
    const emoji = sanitizeSiteEmoji(item.emoji)
    if (emoji) site.emoji = emoji
    if (normalizeNsfw(item.nsfw)) site.nsfw = true
    out.push(site)
    if (out.length >= MAX_CUSTOM_SITES) break
  }
  return out
}

/** Validates/normalizes an untrusted settings-like object into a safe patch. */
export function sanitizeSettingsPatch(input: unknown, now = new Date().toISOString()): SettingsPatch {
  const patch: SettingsPatch = {}
  if (!isRecord(input)) return patch

  if (typeof input.showNSFW === 'boolean') patch.showNSFW = input.showNSFW
  if (typeof input.amoled === 'boolean') patch.amoled = input.amoled
  if (typeof input.preferExternal === 'boolean') patch.preferExternal = input.preferExternal
  if (typeof input.accent === 'string') {
    const accent = parseAccent(input.accent)
    if (accent) patch.accent = accent
  }
  if (typeof input.avatar === 'string') {
    const avatar = sanitizeAvatar(input.avatar)
    if (avatar) patch.avatar = avatar
  }
  if (typeof input.prefLang === 'string') {
    const lang = input.prefLang.trim()
    if (lang && lang.length <= 24 && /^[a-zA-Z0-9_-]+$/.test(lang)) patch.prefLang = lang
  }

  const bookmarks = sanitizeBookmarks(input.bookmarks, now)
  if (bookmarks) patch.bookmarks = bookmarks
  const recents = sanitizeRecents(input.recents, now)
  if (recents) patch.recents = recents
  const favorites = sanitizeFavorites(input.iptvFavorites)
  if (favorites) patch.iptvFavorites = favorites
  const customSites = sanitizeCustomSites(input.customSites, now)
  if (customSites) patch.customSites = customSites
  const embedExternalHosts = normalizeEmbedExternalHosts(input.embedExternalHosts)
  if (embedExternalHosts) patch.embedExternalHosts = embedExternalHosts

  return patch
}

/** Serializes a portable JSON backup of the user's data and preferences. */
export function exportSettingsText(settings: UserSettings, now = new Date()): string {
  const patch = sanitizeSettingsPatch(settings, now.toISOString())
  return JSON.stringify(
    {
      app: SETTINGS_EXPORT_APP,
      version: SETTINGS_EXPORT_VERSION,
      exportedAt: now.toISOString(),
      settings: patch,
    },
    null,
    2,
  )
}

/** Parses an exported backup file. Accepts our envelope or a bare settings object. */
export function parseSettingsFile(text: string): ParseSettingsResult {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'The file is empty' }
  }
  if (text.length > MAX_FILE_CHARS) {
    return { ok: false, error: 'That file is too large to be a settings backup' }
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not valid JSON' }
  }
  if (!isRecord(raw)) return { ok: false, error: 'No Perry Hub settings found in this file' }

  let source: unknown = raw
  let exportedAt: string | undefined
  if ('app' in raw || 'settings' in raw) {
    if (raw.app !== SETTINGS_EXPORT_APP) {
      return { ok: false, error: 'This is not a Perry Hub settings file' }
    }
    if (typeof raw.version === 'number' && raw.version > SETTINGS_EXPORT_VERSION) {
      return { ok: false, error: 'This backup was made by a newer version of Perry Hub' }
    }
    if (!isRecord(raw.settings)) {
      return { ok: false, error: 'No Perry Hub settings found in this file' }
    }
    source = raw.settings
    if (typeof raw.exportedAt === 'string') exportedAt = raw.exportedAt
  }

  const settings = sanitizeSettingsPatch(source)
  if (Object.keys(settings).length === 0) {
    return { ok: false, error: 'No Perry Hub settings found in this file' }
  }
  return exportedAt ? { ok: true, settings, exportedAt } : { ok: true, settings }
}

/** True when a guest profile has anything worth carrying over to an account. */
export function hasMeaningfulGuestData(settings: UserSettings): boolean {
  return (
    (settings.bookmarks?.length || 0) > 0 ||
    (settings.recents?.length || 0) > 0 ||
    (settings.iptvFavorites?.length || 0) > 0 ||
    (settings.customSites?.length || 0) > 0 ||
    settings.showNSFW === true ||
    settings.amoled === true ||
    settings.preferExternal === true ||
    (settings.embedExternalHosts?.length || 0) > 0 ||
    !isDefaultAvatar(settings.avatar) ||
    resolveAccent(settings.accent).value !== DEFAULT_ACCENT ||
    (!!settings.prefLang && settings.prefLang !== 'all')
  )
}

function mergeBookmarks(existing: BookmarkedSource[], guest: BookmarkedSource[]): BookmarkedSource[] {
  const seen = new Set(existing.map((b) => b.url))
  const out = existing.slice()
  for (const item of guest) {
    if (seen.has(item.url)) continue
    seen.add(item.url)
    out.push(item)
    if (out.length >= MAX_BOOKMARKS) break
  }
  return out
}

function mergeRecents(existing: RecentSource[], guest: RecentSource[]): RecentSource[] {
  const byUrl = new Map<string, RecentSource>()
  for (const item of [...existing, ...guest]) {
    const prev = byUrl.get(item.url)
    if (!prev) {
      byUrl.set(item.url, { ...item })
      continue
    }
    const newest = Date.parse(item.visitedAt) > Date.parse(prev.visitedAt) ? item : prev
    const older = newest === item ? prev : item
    const merged: RecentSource = {
      ...newest,
      visits: Math.min(MAX_VISITS, (prev.visits || 1) + (item.visits || 1) - 1),
      note: newest.note || older.note,
    }
    if (!merged.note) delete merged.note
    byUrl.set(item.url, merged)
  }
  return [...byUrl.values()]
    .sort((a, b) => Date.parse(b.visitedAt) - Date.parse(a.visitedAt))
    .slice(0, MAX_RECENTS)
}

function mergeFavorites(existing: string[], guest: string[]): string[] {
  const out = existing.slice()
  const seen = new Set(out)
  for (const url of guest) {
    if (seen.has(url)) continue
    seen.add(url)
    out.push(url)
    if (out.length >= MAX_FAVORITES) break
  }
  return out
}

function mergeExternalHosts(existing: string[], guest: string[]): string[] {
  const out = normalizeEmbedExternalHosts([...existing, ...guest]) || []
  return out
}

function mergeCustomSites(existing: CustomSite[], guest: CustomSite[]): CustomSite[] {
  const seen = new Set(existing.map((site) => site.url))
  const usedIds = new Set(existing.map((site) => site.id))
  const out = existing.slice()
  for (const site of guest) {
    if (seen.has(site.url)) continue
    seen.add(site.url)
    const next = usedIds.has(site.id)
      ? { ...site, id: stableSiteId(site.url, usedIds) }
      : site
    usedIds.add(next.id)
    out.push(next)
    if (out.length >= MAX_CUSTOM_SITES) break
  }
  return out
}

/**
 * Merges a guest profile into an account profile.
 * Bookmarks, recents, My Sites and IPTV favorites are unioned (no data is lost). When
 * `preferGuestPrefs` is true (new account / returning to guest) the guest's
 * appearance and preference choices win; otherwise the existing account's
 * preferences are kept.
 */
export function mergeGuestSettings(
  existing: UserSettings,
  guest: Partial<UserSettings>,
  options: { preferGuestPrefs?: boolean } = {},
): UserSettings {
  const next: UserSettings = {
    ...existing,
    bookmarks: mergeBookmarks(existing.bookmarks || [], guest.bookmarks || []),
    recents: mergeRecents(existing.recents || [], guest.recents || []),
    iptvFavorites: mergeFavorites(existing.iptvFavorites || [], guest.iptvFavorites || []),
    embedExternalHosts: mergeExternalHosts(
      existing.embedExternalHosts || [],
      guest.embedExternalHosts || [],
    ),
    customSites: mergeCustomSites(existing.customSites || [], guest.customSites || []),
  }

  if (options.preferGuestPrefs) {
    if (typeof guest.showNSFW === 'boolean') next.showNSFW = guest.showNSFW
    if (typeof guest.amoled === 'boolean') next.amoled = guest.amoled
    if (typeof guest.preferExternal === 'boolean') next.preferExternal = guest.preferExternal
    const guestAccent = parseAccent(guest.accent)
    if (guestAccent) next.accent = guestAccent
    if (guest.prefLang) next.prefLang = guest.prefLang
    if (guest.avatar !== undefined) {
      const guestAvatar = sanitizeAvatar(guest.avatar)
      if (guestAvatar) next.avatar = guestAvatar
    }
  }

  next.accent = normalizeAccent(next.accent)
  const avatar = sanitizeAvatar(next.avatar)
  if (avatar) next.avatar = avatar
  else delete next.avatar
  return next
}
