'use client'
import { useCallback, useEffect, useState } from 'react'
import { GUIDE_SOURCE, nowAndNext, type ChannelGuide } from '@/lib/iptv-guide'
import type { Channel } from '@/lib/types'

export function useIPTVGuide() {
  const [guide, setGuide] = useState<ChannelGuide>({})
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const controller = new AbortController()

    const refresh = async () => {
      try {
        const res = await fetch('/api/iptv/guide', { signal: controller.signal })
        if (res.ok) {
          const data = await res.json() as ChannelGuide
          if (!controller.signal.aborted) setGuide(data)
        }
      } catch {
        // Guide availability never affects channel playback or browsing.
      }
    }
    void refresh()
    const refreshTimer = window.setInterval(refresh, 5 * 60_000)
    const clockTimer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => {
      controller.abort()
      window.clearInterval(refreshTimer)
      window.clearInterval(clockTimer)
    }
  }, [])

  const scheduleFor = useCallback((channel: Channel) => {
    const id = channel.guideId
    const programmes = channel.source === GUIDE_SOURCE && id && Object.hasOwn(guide, id) ? guide[id] : []
    return nowAndNext(programmes, now)
  }, [guide, now])

  return { scheduleFor, now }
}
