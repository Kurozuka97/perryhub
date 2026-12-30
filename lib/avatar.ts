/**
 * Profile avatar helpers (presets + user-uploaded images).
 * Pure + dependency-free so they can be unit-tested in Node.
 *
 * Avatar values stored in settings are one of:
 *   - `preset:<id>` for a built-in preset (including `preset:default`)
 *   - `data:image/(png|jpeg|webp);base64,...` for an uploaded photo
 * Uploaded photos are centre-cropped and resized to 192 px in the browser
 * before saving, so they stay tiny inside the synced settings document.
 */

export interface AvatarPreset {
  id: string
  label: string
  /** Emoji glyph; empty for the default brand/user mark. */
  glyph: string
  /** Gradient start/end colours for the preset tile. */
  from: string
  to: string
}

export const DEFAULT_AVATAR = 'preset:default'

/** Built-in profile icons — the first entry resets to the default look. */
export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  { id: 'default', label: 'Default', glyph: '', from: '#5B8CFF', to: '#3047A8' },
  { id: 'fox', label: 'Fox', glyph: '🦊', from: '#FFB86B', to: '#D95B1F' },
  { id: 'panda', label: 'Panda', glyph: '🐼', from: '#A9C4FF', to: '#3E5CC9' },
  { id: 'rocket', label: 'Rocket', glyph: '🚀', from: '#8E9BFF', to: '#4338CA' },
  { id: 'moon', label: 'Moon', glyph: '🌙', from: '#C9B0FF', to: '#6B3FC4' },
  { id: 'bolt', label: 'Bolt', glyph: '⚡', from: '#FFE07A', to: '#E08A00' },
  { id: 'headphones', label: 'Headphones', glyph: '🎧', from: '#6EE7E0', to: '#0F766E' },
  { id: 'popcorn', label: 'Popcorn', glyph: '🍿', from: '#FFA8C8', to: '#BE185D' },
  { id: 'books', label: 'Books', glyph: '📚', from: '#86EFAC', to: '#15803D' },
  { id: 'gamepad', label: 'Gamepad', glyph: '🎮', from: '#B39BFF', to: '#5B21B6' },
  { id: 'alien', label: 'Alien', glyph: '👾', from: '#B6F36B', to: '#3F7A12' },
  { id: 'wave', label: 'Wave', glyph: '🌊', from: '#7DD3FC', to: '#0369A1' },
]

/** Maximum length of a stored avatar value (uploaded photos are ~10–20 KB). */
export const MAX_AVATAR_VALUE_CHARS = 80_000

/** Downscaled upload target: sharp at 52–76 px on 3x screens, still tiny. */
export const AVATAR_UPLOAD_DIMENSION = 192

const AVATAR_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/

/** Validates an untrusted avatar value; returns the normalized value or undefined. */
export function sanitizeAvatar(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined
  const value = input.trim()
  if (!value || value.length > MAX_AVATAR_VALUE_CHARS) return undefined
  if (value.startsWith('preset:')) {
    const id = value.slice('preset:'.length)
    return AVATAR_PRESETS.some((preset) => preset.id === id) ? value : undefined
  }
  return AVATAR_DATA_URL_RE.test(value) ? value : undefined
}

export type ResolvedAvatar =
  | { kind: 'image'; src: string }
  | { kind: 'preset'; preset: AvatarPreset }
  | { kind: 'default' }

/** Resolves any stored avatar value to something renderable. */
export function resolveAvatar(value?: string | null): ResolvedAvatar {
  const clean = sanitizeAvatar(value)
  if (!clean) return { kind: 'default' }
  if (clean.startsWith('data:image/')) return { kind: 'image', src: clean }
  const preset = AVATAR_PRESETS.find((item) => `preset:${item.id}` === clean)
  if (!preset || preset.id === 'default') return { kind: 'default' }
  return { kind: 'preset', preset }
}

/** True when the value is an uploaded (data URL) avatar image. */
export function isUploadedAvatar(value?: string | null): boolean {
  return resolveAvatar(value).kind === 'image'
}

/** True when the value is the default (no chosen icon) look. */
export function isDefaultAvatar(value?: string | null): boolean {
  return resolveAvatar(value).kind === 'default'
}
