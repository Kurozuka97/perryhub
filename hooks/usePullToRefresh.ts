'use client'
import { useCallback, useRef, useState, type TouchEvent } from 'react'

export const PULL_THRESHOLD = 64
const MAX_PULL = 96

/**
 * Lightweight pull-to-refresh for a scrollable container (touch only).
 * Attach `handlers` to the element that actually scrolls (the one with
 * overflow-y-auto); the gesture only engages when its scrollTop is 0 and the
 * finger moves downward. We never call preventDefault, so native scrolling
 * and iOS rubber-banding keep working normally.
 */
export function usePullToRefresh(
  onRefresh: () => Promise<unknown> | unknown,
  enabled = true,
) {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startY = useRef<number | null>(null)
  const pullRef = useRef(0)
  const trackingRef = useRef(false)
  const refreshingRef = useRef(false)

  const updatePull = useCallback((value: number) => {
    pullRef.current = value
    setPull(value)
  }, [])

  const onTouchStart = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (!enabled || refreshingRef.current) return
      const el = e.currentTarget
      if (el.scrollTop > 0) return
      startY.current = e.touches[0]?.clientY ?? null
      trackingRef.current = false
    },
    [enabled],
  )

  const onTouchMove = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (startY.current === null || refreshingRef.current || !enabled) return
      const el = e.currentTarget
      if (el.scrollTop > 0) {
        startY.current = null
        trackingRef.current = false
        updatePull(0)
        return
      }
      const y = e.touches[0]?.clientY ?? startY.current
      const dy = y - startY.current
      if (dy <= 0) {
        if (pullRef.current !== 0) updatePull(0)
        return
      }
      trackingRef.current = true
      updatePull(Math.min(MAX_PULL, Math.round(dy * 0.5)))
    },
    [enabled, updatePull],
  )

  const finish = useCallback(async () => {
    if (startY.current === null) return
    startY.current = null
    const trigger = trackingRef.current && pullRef.current >= PULL_THRESHOLD
    trackingRef.current = false
    if (!trigger) {
      updatePull(0)
      return
    }
    refreshingRef.current = true
    setRefreshing(true)
    updatePull(PULL_THRESHOLD)
    try {
      await onRefresh()
    } catch {
      // refresh failure is non-fatal
    } finally {
      refreshingRef.current = false
      setRefreshing(false)
      updatePull(0)
    }
  }, [onRefresh, updatePull])

  const onTouchEnd = useCallback(() => {
    void finish()
  }, [finish])

  const onTouchCancel = useCallback(() => {
    startY.current = null
    trackingRef.current = false
    if (!refreshingRef.current) updatePull(0)
  }, [updatePull])

  return {
    pull,
    refreshing,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
  }
}
