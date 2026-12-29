/**
 * Helpers for user-added “My Sites” entries.
 * Pure + dependency-free (safe for Node unit tests and the browser).
 */

import type { CustomSite, Source } from './types.ts'
import { isPrivateAddress } from './net.ts'

export const MAX_CUSTOM_SITES = 50
export const MAX_CUSTOM_SITE_NAME = 120
export const MAX_CUSTOM_SITE_EMOJI_UNITS = 16
export const MAX_CUSTOM_SITE_EMOJI_POINTS = 8

export interface CustomSiteDraft {
  name?: string
  url: string
  emoji?: string
  nsfw?: boolean
}

export type CustomSiteResult =
  | { ok: true; site: CustomSite }
  | { ok: false; error: string }

/** Shape a saved site as a Source so cards, search and the detail sheet can render it. */
export function customSiteToSource(site: CustomSite): Source {
  return {
    name: site.name,
    lang: '',
    nsfw: site.nsfw ? 1 : 0,
    baseUrl: site.url,
    ...(site.emoji ? { emoji: site.emoji } : {}),
  }
}

/** Sites visible under the current 18+ preference. */
export function visibleCustomSites(sites: CustomSite[] | undefined, showNSFW: boolean): CustomSite[] {
  const list = sites || []
  return showNSFW ? list : list.filter((site) => !site.nsfw)
}

/** Finds a saved site by its normalized URL. */
export function findCustomSiteByUrl(sites: CustomSite[] | undefined, url: string): CustomSite | undefined {
  if (!url) return undefined
  return (sites || []).find((site) => site.url === url)
}

function hostnameOfUrl(url: string): string {
  try {
    const host = new URL(url).hostname
    return host.replace(/^www\./i, '')
  } catch {
    return url
  }
}

/**
 * Normalizes a user-typed address: adds `https://` when no scheme is given and
 * accepts only public http(s) URLs (no credentials, no localhost/LAN targets —
 * those could never be embedded or opened by the app anyway).
 */
export function normalizeCustomSiteUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let raw = input.trim()
  if (!raw || raw.length > 2048) return null
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) raw = `https://${raw}`
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password) return null
    if (isPrivateAddress(url.hostname)) return null
    return url.href
  } catch {
    return null
  }
}

/** Keeps an optional single-glyph emoji/symbol; drops whitespace and junk. */
export function sanitizeSiteEmoji(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined
  const cleaned = input.trim()
  // Reject anything containing whitespace/control characters rather than
  // gluing words together (“two words” should never become “twowords”).
  if (!cleaned || /[\s\u0000-\u001f\u007f]/.test(cleaned)) return undefined
  if (cleaned.length > MAX_CUSTOM_SITE_EMOJI_UNITS) return undefined
  if (Array.from(cleaned).length > MAX_CUSTOM_SITE_EMOJI_POINTS) return undefined
  return cleaned
}

function randomSiteId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `site-${crypto.randomUUID()}`
    }
  } catch {
    // fall through to the timestamp id
  }
  return `site-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Validates a draft against the saved list and produces the site to store.
 * Editing keeps the existing id/addedAt; adding prepends (caller decides order).
 */
export function buildCustomSite(
  draft: CustomSiteDraft,
  existing: CustomSite[],
  editing?: CustomSite | null,
  now = new Date().toISOString(),
  idFactory: () => string = randomSiteId,
): CustomSiteResult {
  const rawUrl = typeof draft.url === 'string' ? draft.url.trim() : ''
  if (!rawUrl) return { ok: false, error: 'Enter a website address' }
  const url = normalizeCustomSiteUrl(rawUrl)
  if (!url) return { ok: false, error: 'Enter a public website link, like mangadex.org' }

  if (existing.some((site) => site.url === url && site.id !== editing?.id)) {
    return { ok: false, error: 'This site is already in My Sites' }
  }
  if (!editing && existing.length >= MAX_CUSTOM_SITES) {
    return { ok: false, error: `My Sites is full — remove one to add another (max ${MAX_CUSTOM_SITES})` }
  }

  const rawName = typeof draft.name === 'string' ? draft.name.trim().replace(/\s+/g, ' ') : ''
  const name = (rawName || hostnameOfUrl(url)).slice(0, MAX_CUSTOM_SITE_NAME)
  const emoji = sanitizeSiteEmoji(draft.emoji)

  const site: CustomSite = {
    id: editing?.id || idFactory(),
    name,
    url,
    addedAt: editing?.addedAt || now,
  }
  if (emoji) site.emoji = emoji
  if (draft.nsfw) site.nsfw = true
  return { ok: true, site }
}
