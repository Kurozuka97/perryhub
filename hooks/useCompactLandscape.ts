'use client'

import { useEffect, useState } from 'react'

/** Matches the short landscape and touch-landscape layouts in globals.css. */
export const COMPACT_LANDSCAPE_QUERY =
  '(orientation: landscape) and (max-height: 540px), (orientation: landscape) and (pointer: coarse)'

/**
 * True while the compact landscape chrome is active. Home keeps its greeting
 * header above the pinned search there so the existing scroll-collapse rules
 * can hide it; everywhere else the header scrolls away with the content.
 */
export function useCompactLandscape(): boolean {
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const query = window.matchMedia(COMPACT_LANDSCAPE_QUERY)
    const sync = () => setCompact(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  return compact
}
