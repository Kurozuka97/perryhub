/**
 * Accent colour resolution shared by the page shell, Settings and unit tests.
 * Pure helpers only — `applyAccent` is the single DOM touchpoint.
 */

import {
  ACCENT_OPTIONS,
  DEFAULT_ACCENT,
  LEGACY_ACCENT_IDS,
  type AccentId,
  type AccentValue,
} from './types.ts'

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** Minimum contrast of accent text against the near-black app background. */
export const MIN_ACCENT_CONTRAST = 3

export interface ResolvedAccent {
  /** Canonical preset id or lowercase #rrggbb. */
  value: AccentValue
  hex: string
  /** Space-separated RGB channels for rgb(var(--accent-rgb) / alpha). */
  rgb: string
  /** Readable text/icon colour placed on top of the accent. */
  ink: string
  custom: boolean
}

/** Expands #rgb to #rrggbb and normalizes to lowercase; rejects anything else. */
export function normalizeHexColor(value?: string | null): `#${string}` | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!HEX_RE.test(raw)) return null
  const digits = raw.slice(1).toLowerCase()
  const hex = digits.length === 3
    ? `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`
    : `#${digits}`
  return hex as `#${string}`
}

/** Accepts presets, legacy preset ids and custom hex; returns null when invalid. */
export function parseAccent(value?: string | null): AccentValue | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  if (Object.prototype.hasOwnProperty.call(LEGACY_ACCENT_IDS, raw)) return LEGACY_ACCENT_IDS[raw]
  const preset = ACCENT_OPTIONS.find((option) => option.id === raw.toLowerCase())
  if (preset) return preset.id
  return normalizeHexColor(raw)
}

export function normalizeAccent(value?: string | null): AccentValue {
  return parseAccent(value) ?? DEFAULT_ACCENT
}

function rgbChannels(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex) || '#5b8cff'
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ]
}

function channelToLinear(channel: number): number {
  const s = channel / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = rgbChannels(hex)
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b)
}

/** Picks near-black or white ink, whichever has more contrast on the accent. */
export function accentInkFor(hex: string): string {
  const luminance = relativeLuminance(hex)
  const darkContrast = (luminance + 0.05) / 0.05
  const lightContrast = 1.05 / (luminance + 0.05)
  return lightContrast > darkContrast ? '#ffffff' : '#08080a'
}

/** Contrast ratio of accent-coloured text on the app's near-black canvas. */
export function accentContrastOnDark(hex: string): number {
  return (relativeLuminance(hex) + 0.05) / (relativeLuminance('#050506') + 0.05)
}

function channelsToHex(r: number, g: number, b: number): `#${string}` {
  const byte = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
  return `#${byte(r)}${byte(g)}${byte(b)}` as `#${string}`
}

/**
 * Keeps a custom accent readable as text on the dark canvas. Colours that
 * already pass MIN_ACCENT_CONTRAST are untouched; darker ones are blended
 * toward white just enough to reach it (used for old/imported/synced values).
 */
export function ensureReadableAccent(hex: string): `#${string}` {
  const normalized = normalizeHexColor(hex)
  if (!normalized) return '#5b8cff'
  if (accentContrastOnDark(normalized) >= MIN_ACCENT_CONTRAST) return normalized

  const [r, g, b] = rgbChannels(normalized)
  let low = 0
  let high = 1
  let best: `#${string}` = '#ffffff'
  for (let i = 0; i < 24; i++) {
    const t = (low + high) / 2
    const candidate = channelsToHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t)
    if (accentContrastOnDark(candidate) >= MIN_ACCENT_CONTRAST) {
      best = candidate
      high = t
    } else {
      low = t
    }
  }
  return best
}

export function resolveAccent(value?: string | null): ResolvedAccent {
  const canonical = normalizeAccent(value)
  const preset = ACCENT_OPTIONS.find((option) => option.id === canonical)
  const hex: `#${string}` = preset ? (preset.color as `#${string}`) : ensureReadableAccent(canonical)
  const [r, g, b] = rgbChannels(hex)
  const custom = !preset
  return {
    value: preset ? preset.id : hex,
    hex,
    rgb: `${r} ${g} ${b}`,
    ink: preset ? preset.ink : accentInkFor(hex),
    custom,
  }
}

/** Writes the accent variables onto <html>; portaled surfaces inherit them. */
export function applyAccent(root: HTMLElement, value?: string | null): ResolvedAccent {
  const resolved = resolveAccent(value)
  root.style.setProperty('--accent-rgb', resolved.rgb)
  root.style.setProperty('--accent-ink', resolved.ink)
  root.dataset.accent = resolved.custom ? 'custom' : (resolved.value as AccentId)
  return resolved
}
