/**
 * PWA metadata helpers shared by the layout, manifest and tests.
 * Pure data/functions only so it can be imported from Node tests.
 */

export const THEME_COLORS = {
  blue: '#050506',
  tangerine: '#050506',
  lilac: '#050506',
  amoled: '#000000',
} as const

export const DEFAULT_THEME_COLOR = THEME_COLORS.blue

function accentKey(accent?: string | null): keyof typeof THEME_COLORS {
  if (accent === 'tangerine' || accent === 'orange') return 'tangerine'
  if (accent === 'lilac' || accent === 'violet') return 'lilac'
  return 'blue'
}

/** Browser chrome / status-bar colour matching the active accent and AMOLED mode. */
export function themeColorFor(settings: { accent?: string | null; amoled?: boolean | null }): string {
  if (settings.amoled) return THEME_COLORS.amoled
  return THEME_COLORS[accentKey(settings.accent)]
}

export interface ManifestShortcut {
  id: string
  name: string
  short_name: string
  url: string
  description: string
}

/** Long-press shortcuts on the Home Screen / installed app icon. */
export const MANIFEST_SHORTCUTS: ManifestShortcut[] = [
  { id: 'manga', name: 'Manga', short_name: 'Manga', url: '/?open=manga', description: 'Browse manga sources' },
  { id: 'anime', name: 'Anime', short_name: 'Anime', url: '/?open=anime', description: 'Browse anime sources' },
  { id: 'iptv', name: 'Live TV', short_name: 'IPTV', url: '/?open=iptv', description: 'Watch IPTV channels' },
  { id: 'bookmarks', name: 'Bookmarks', short_name: 'Saved', url: '/?open=bookmarks', description: 'Open your bookmarks' },
]

export interface SplashDevice {
  label: string
  /** CSS logical width × height in portrait. */
  width: number
  height: number
  dpr: number
}

/**
 * iPhone / iPad screens we generate launch images for. `media` queries use
 * the logical CSS size and device pixel ratio, matching Apple's docs.
 */
export const SPLASH_DEVICES: SplashDevice[] = [
  { label: 'iPhone 16 Pro Max', width: 440, height: 956, dpr: 3 },
  { label: 'iPhone 16 Pro', width: 402, height: 874, dpr: 3 },
  { label: 'iPhone 14 Pro Max', width: 430, height: 932, dpr: 3 },
  { label: 'iPhone 12 Pro Max', width: 428, height: 926, dpr: 3 },
  { label: 'iPhone 14 Pro', width: 393, height: 852, dpr: 3 },
  { label: 'iPhone 13', width: 390, height: 844, dpr: 3 },
  { label: 'iPhone X', width: 375, height: 812, dpr: 3 },
  { label: 'iPhone 11 Pro Max', width: 414, height: 896, dpr: 3 },
  { label: 'iPhone 11', width: 414, height: 896, dpr: 2 },
  { label: 'iPhone SE', width: 375, height: 667, dpr: 2 },
  { label: 'iPad Pro 12.9', width: 1024, height: 1366, dpr: 2 },
  { label: 'iPad Pro 11', width: 834, height: 1194, dpr: 2 },
  { label: 'iPad Air', width: 820, height: 1180, dpr: 2 },
  { label: 'iPad 10.2', width: 810, height: 1080, dpr: 2 },
  { label: 'iPad 9.7', width: 768, height: 1024, dpr: 2 },
]

export interface SplashScreen {
  url: string
  media: string
  width: number
  height: number
  label: string
}

/** Builds the apple-touch-startup-image list (portrait + landscape per device). */
export function buildSplashScreens(devices: SplashDevice[] = SPLASH_DEVICES): SplashScreen[] {
  const screens: SplashScreen[] = []
  for (const device of devices) {
    const portraitW = device.width * device.dpr
    const portraitH = device.height * device.dpr
    screens.push({
      url: `/splash/splash-${portraitW}x${portraitH}.png`,
      media:
        `screen and (device-width: ${device.width}px) and (device-height: ${device.height}px) ` +
        `and (-webkit-device-pixel-ratio: ${device.dpr}) and (orientation: portrait)`,
      width: portraitW,
      height: portraitH,
      label: `${device.label} portrait`,
    })
    screens.push({
      url: `/splash/splash-${portraitH}x${portraitW}.png`,
      media:
        `screen and (device-width: ${device.height}px) and (device-height: ${device.width}px) ` +
        `and (-webkit-device-pixel-ratio: ${device.dpr}) and (orientation: landscape)`,
      width: portraitH,
      height: portraitW,
      label: `${device.label} landscape`,
    })
  }
  return screens
}

/** True on iPhone/iPad/iPod, including iPadOS which reports a Mac UA. */
export function isIosDevice(userAgent?: string, maxTouchPoints = 0): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (/iPad|iPhone|iPod/i.test(ua)) return true
  return /Macintosh/i.test(ua) && maxTouchPoints > 1
}

/** True when running as an installed Home Screen web app. */
export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (window.matchMedia('(display-mode: standalone)').matches) return true
    if (window.matchMedia('(display-mode: fullscreen)').matches) return true
  } catch {
    // matchMedia unavailable
  }
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true
}
