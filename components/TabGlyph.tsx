'use client'
import { BookOpen, Bookmark, CirclePlay, Grid2x2Plus, Sparkles, Tv, type LucideIcon } from 'lucide-react'
import type { LibraryTab } from '@/lib/types'

const TAB_ICONS: Record<LibraryTab, LucideIcon> = {
  manga: BookOpen,
  anime: CirclePlay,
  alternative: Sparkles,
  mysites: Grid2x2Plus,
  iptv: Tv,
  bookmarks: Bookmark,
}

/**
 * Semantic icons for Manga / Anime / Alt / My Sites / IPTV / Bookmarks, built
 * on the same Lucide family as the UI icon pack. Pass `filled` for the active
 * state (solid glyph instead of a line icon).
 */
export default function TabGlyph({
  tab,
  size = 20,
  filled = false,
}: {
  tab: LibraryTab
  size?: number
  filled?: boolean
}) {
  const Glyph = TAB_ICONS[tab]
  if (!Glyph) return null
  return (
    <Glyph
      size={size}
      strokeWidth={size < 16 ? 2.1 : 1.8}
      fill={filled ? 'currentColor' : 'none'}
      aria-hidden="true"
      focusable="false"
    />
  )
}
