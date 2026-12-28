import type { MetadataRoute } from 'next'
import { DEFAULT_THEME_COLOR, MANIFEST_SHORTCUTS } from '@/lib/pwa'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Perry Hub',
    short_name: 'Perry Hub',
    description: "By Kuro — May our journey end when we isekai'd by truck-kun",
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: DEFAULT_THEME_COLOR,
    theme_color: DEFAULT_THEME_COLOR,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: MANIFEST_SHORTCUTS.map((shortcut) => ({
      ...shortcut,
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
    })),
  }
}
