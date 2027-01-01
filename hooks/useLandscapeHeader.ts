'use client'

import { useEffect, useRef, useState, type UIEvent } from 'react'

const LANDSCAPE_QUERY = '(orientation: landscape) and (max-height: 540px), (orientation: landscape) and (pointer: coarse)'
const SCROLL_THRESHOLD = 24

export function useLandscapeHeader(page: string | null, embedded: boolean) {
  const [collapsed, setCollapsed] = useState(false)
  const enabled = useRef(false)
  const position = useRef({ previous: 0, travel: 0 })

  useEffect(() => {
    position.current = { previous: 0, travel: 0 }
    setCollapsed(false)
  }, [page, embedded])

  useEffect(() => {
    const landscape = window.matchMedia(LANDSCAPE_QUERY)
    const sync = () => {
      enabled.current = landscape.matches
      position.current = { previous: 0, travel: 0 }
      setCollapsed(false)
    }
    sync()
    landscape.addEventListener('change', sync)
    return () => landscape.removeEventListener('change', sync)
  }, [])

  const onScroll = (event: UIEvent<HTMLElement>) => {
    const scroller = event.target
    if (!enabled.current || embedded || !(scroller instanceof HTMLElement) || !scroller.hasAttribute('data-library-scroller')) return

    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
    // iOS elastic scrolling can briefly report offsets beyond the range.
    const top = Math.min(max, Math.max(0, scroller.scrollTop))
    const tracker = position.current
    const delta = top - tracker.previous
    tracker.previous = top
    if (delta === 0) return
    tracker.travel = Math.sign(delta) === Math.sign(tracker.travel) ? tracker.travel + delta : delta

    if (collapsed) {
      if (top <= 4 || tracker.travel <= -SCROLL_THRESHOLD) {
        tracker.travel = 0
        setCollapsed(false)
      }
    } else if (top >= SCROLL_THRESHOLD && tracker.travel >= SCROLL_THRESHOLD) {
      const main = event.currentTarget
      const headerHeight = (main.querySelector<HTMLElement>('.section-heading')?.offsetHeight ?? 0)
        + (main.parentElement?.querySelector<HTMLElement>('.main-navbar')?.offsetHeight ?? 0)
      // Leave enough scroll range for the larger viewport. Otherwise the
      // browser can jump back up and immediately show the header again.
      if (max - top >= headerHeight + 16) {
        tracker.travel = 0
        setCollapsed(true)
      }
    }
  }

  return { collapsed, onScroll }
}
