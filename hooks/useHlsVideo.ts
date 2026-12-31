'use client'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import Hls from 'hls.js'

export type VideoStatus = 'loading' | 'playing' | 'error'

function isNotAllowed(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'NotAllowedError'
  )
}

/**
 * Shared playback engine for the IPTV players and movie preview.
 *
 * Native HLS is always preferred (Safari/iOS support it natively and keep
 * AirPlay, Picture-in-Picture and background audio), with hls.js only as a
 * fallback for browsers without native support.
 */
export function useHlsVideo(
  url: string | null,
  videoRef: RefObject<HTMLVideoElement | null>,
  format: 'hls' | 'mp4' = 'hls',
): VideoStatus {
  const [status, setStatus] = useState<VideoStatus>('loading')
  const hlsRef = useRef<Hls | null>(null)

  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !url) return

    setStatus('loading')
    cleanupHls()

    // Mixed content: an HTTPS page (Perry Hub) cannot load http:// media in
    // Safari or Chrome — fail fast with a clear state instead of a dead player.
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && url.startsWith('http://')) {
      setStatus('error')
      return
    }

    let disposed = false
    const onPlaying = () => {
      if (!disposed) setStatus('playing')
    }
    const onError = () => {
      if (!disposed) setStatus('error')
    }
    video.addEventListener('playing', onPlaying)
    video.addEventListener('error', onError)

    const supportsNativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== ''

    const startNative = () => {
      video.src = url
      video.load()

      const tryPlay = () => {
        if (disposed) return
        // NotAllowedError = autoplay blocked (user can press play via
        // controls); real stream failures surface via the media 'error' event.
        video.play().catch(() => {})
      }

      if (video.readyState >= 1) tryPlay()
      else video.addEventListener('loadedmetadata', tryPlay, { once: true })
    }

    if (format === 'mp4' || supportsNativeHls) {
      startNative()
    } else if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true })
      hls.subtitleDisplay = false
      hlsRef.current = hls
      let networkRetries = 0
      let mediaRetries = 0

      hls.loadSource(url)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch((error: unknown) => {
          if (!isNotAllowed(error) && !disposed) setStatus('error')
        })
      })
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
          networkRetries += 1
          hls.startLoad()
          return
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
          mediaRetries += 1
          hls.recoverMediaError()
          return
        }
        if (!disposed) setStatus('error')
      })
    } else {
      setStatus('error')
    }

    return () => {
      disposed = true
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('error', onError)
      cleanupHls()
      try {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } catch {
        // ignore teardown errors
      }
    }
  }, [url, videoRef, format, cleanupHls])

  return status
}
