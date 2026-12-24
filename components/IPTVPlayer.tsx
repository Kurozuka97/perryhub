'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import Hls from 'hls.js'
import { useDialog } from '@/hooks/useDialog'

interface Props {
  url: string
  name: string
  onClose: () => void
}

type PlayerStatus = 'loading' | 'playing' | 'error'

const mono = 'var(--font-mono), monospace'

function isNotAllowed(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: string }).name === 'NotAllowedError'
  )
}

export default function IPTVPlayer({ url, name, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const [status, setStatus] = useState<PlayerStatus>('loading')
  const [mounted, setMounted] = useState(false)

  // Portaled to document.body so the fixed overlay is never affected by a
  // transformed/animating ancestor (e.g. the Vault's slide transition).
  useEffect(() => {
    setMounted(true)
  }, [])

  // Escape closes the player; focus moves in and is restored on close.
  useDialog(true, onClose, containerRef)

  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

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

    // Native HLS first: Safari on macOS and all iOS browsers support it.
    // hls.js needs CORS on the stream (many IPTV hosts don't send it) and
    // loses AirPlay / Picture-in-Picture / background audio on iPhone.
    // Since iOS 17.1 Hls.isSupported() returns true on iPhone, so checking
    // hls.js first was actively choosing the worse path on the target device.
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

    if (supportsNativeHls) {
      startNative()
    } else if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true })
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
  }, [url, cleanupHls])

  if (!mounted) return null

  return createPortal(
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${name}`}
      tabIndex={-1}
      className="h-dvh fixed inset-0 z-[200] flex flex-col outline-none"
      style={{ background: '#000', width: '100%' }}
    >
      {/* Header */}
      <div
        className="shrink-0 flex items-center justify-between gap-3 px-4 md:px-6 py-2"
        style={{
          background: 'rgba(6,13,14,0.95)',
          borderBottom: '1px solid rgba(0,201,201,0.1)',
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-2 h-2 rounded-full shrink-0"
            aria-hidden="true"
            style={{
              background: status === 'playing' ? '#00ff88' : status === 'error' ? '#ff4444' : '#ff8c42',
              animation: status === 'loading' ? 'pulse 1.5s infinite' : 'none',
            }}
          />
          <span aria-live="polite" style={{ fontFamily: mono, fontSize: 11, color: '#00c9c9', textTransform: 'uppercase', letterSpacing: 1 }}>
            {status === 'playing' ? 'LIVE' : status === 'error' ? 'ERROR' : 'LOADING'}
          </span>
          <span className="truncate" style={{ fontFamily: mono, fontSize: 11, color: '#a0c4c4', textTransform: 'uppercase' }}>
            {name}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-3 md:px-3 md:py-1.5 rounded transition-colors hover:text-[#e8f5f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9] bg-transparent cursor-pointer"
          style={{ fontFamily: mono, fontSize: 10, color: '#4a8888', border: '1px solid rgba(255,255,255,0.06)', textTransform: 'uppercase', letterSpacing: 1 }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          Close
        </button>
      </div>

      {/* Error State */}
      {status === 'error' && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 z-10 px-6 text-center"
          style={{
            background: '#060d0e',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          role="alert"
        >
          <div style={{
            width: 48, height: 48, borderRadius: '50%',
            background: 'rgba(255,68,68,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ff4444" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          </div>
          <p style={{ fontFamily: mono, fontSize: 11, color: '#ff4444', textTransform: 'uppercase', letterSpacing: 2 }}>
            Stream Unavailable
          </p>
          <p style={{ fontFamily: mono, fontSize: 10, color: '#5a9999', textTransform: 'uppercase', letterSpacing: 1 }}>
            {name}
          </p>
          <p style={{ fontFamily: mono, fontSize: 10, color: '#4a8888', maxWidth: 280, lineHeight: 1.6 }}>
            The channel may be offline, HTTP-only, or blocked in your browser.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-2 min-h-[44px] px-5 py-2 rounded transition-colors hover:border-[rgba(0,201,201,0.5)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9] bg-transparent cursor-pointer"
            style={{ fontFamily: mono, fontSize: 10, color: '#00c9c9', border: '1px solid rgba(0,201,201,0.2)', textTransform: 'uppercase', letterSpacing: 1 }}
          >
            Go Back
          </button>
        </div>
      )}

      {/* Video — flex-1 keeps controls clear of the home indicator / toolbar */}
      <video
        ref={videoRef}
        className="flex-1 w-full min-h-0"
        controls
        autoPlay
        playsInline
        preload="auto"
        {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
        style={{
          background: '#000',
          objectFit: 'contain',
          display: status === 'error' ? 'none' : 'block',
          width: '100%',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      />
    </div>,
    document.body,
  )
}
