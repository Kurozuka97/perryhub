'use client'
import type { VaultTab } from '@/lib/types'

/** Shared line glyphs for Manga / Anime / Alt / IPTV (tab bar, tiles, headers). */
export default function TabGlyph({ tab, size = 20 }: { tab: VaultTab; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }

  switch (tab) {
    case 'manga':
      return (
        <svg {...common}>
          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v16.5H4.5A2.5 2.5 0 0 0 2 22z" />
          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H13v16.5h6.5a2.5 2.5 0 0 1 2.5 2.5z" />
        </svg>
      )
    case 'anime':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9.5" />
          <path d="M10 8.3l6 3.7-6 3.7z" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'alternative':
      return (
        <svg {...common}>
          <path d="M12 3l2.1 5.2L20 10.2l-5.9 2L12 17.5l-2.1-5.3L4 10.2l5.9-2z" />
          <path d="M19 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
        </svg>
      )
    case 'iptv':
      return (
        <svg {...common}>
          <rect x="2.5" y="6.5" width="19" height="13" rx="2.5" />
          <path d="M8 2.5l4 4 4-4" />
        </svg>
      )
    case 'mysites':
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
          <path d="M17 13.5v7M13.5 17h7" />
        </svg>
      )
    case 'bookmarks':
      return (
        <svg {...common}>
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      )
    default:
      return null
  }
}
