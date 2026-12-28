'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '@/hooks/useDialog'
import { useHlsVideo } from '@/hooks/useHlsVideo'

interface Props {
  url: string
  name: string
  onClose: () => void
}

const mono = 'var(--font-mono), monospace'

export default function IPTVPlayer({ url, name, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  const status = useHlsVideo(url, videoRef)

  // Portaled to document.body so the fixed overlay is never affected by a
  // transformed/animating ancestor (e.g. the Vault's slide transition).
  useEffect(() => {
    setMounted(true)
  }, [])

  // Escape closes the player; focus moves in and is restored on close.
  useDialog(true, onClose, containerRef)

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
          background: 'rgba(5,9,10,0.95)',
          borderBottom: '1px solid rgba(255,255,255,0.07)',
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
              background: status === 'playing' ? '#00ff88' : status === 'error' ? '#f87171' : '#ff8c42',
              boxShadow: status === 'playing' ? '0 0 8px rgba(0,255,136,0.55)' : 'none',
              animation: status === 'loading' ? 'pulse 1.5s infinite' : 'none',
            }}
          />
          <span aria-live="polite" style={{ fontFamily: mono, fontSize: 11, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: 1 }}>
            {status === 'playing' ? 'LIVE' : status === 'error' ? 'ERROR' : 'LOADING'}
          </span>
          <span className="truncate" style={{ fontFamily: mono, fontSize: 11, color: 'rgba(238,247,247,0.6)', textTransform: 'uppercase' }}>
            {name}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="press shrink-0 flex items-center justify-center gap-2 min-h-[44px] px-3.5 rounded-full hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent bg-transparent cursor-pointer"
          style={{ fontFamily: mono, fontSize: 10, color: 'rgba(238,247,247,0.65)', border: '1px solid rgba(255,255,255,0.1)', textTransform: 'uppercase', letterSpacing: 1 }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          Back
        </button>
      </div>

      {/* Error State */}
      {status === 'error' && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 z-10 px-6 text-center app-shell"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          role="alert"
        >
          <div style={{
            width: 52, height: 52, borderRadius: '50%',
            background: 'rgba(248,113,113,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          </div>
          <p style={{ fontFamily: mono, fontSize: 11, color: '#f87171', textTransform: 'uppercase', letterSpacing: 2 }}>
            Stream Unavailable
          </p>
          <p style={{ fontFamily: mono, fontSize: 10, color: 'rgba(238,247,247,0.5)', textTransform: 'uppercase', letterSpacing: 1 }}>
            {name}
          </p>
          <p style={{ fontFamily: mono, fontSize: 10, color: 'rgba(238,247,247,0.4)', maxWidth: 280, lineHeight: 1.6 }}>
            The channel may be offline, HTTP-only, or blocked in your browser.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="press mt-2 min-h-[44px] px-5 py-2 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent bg-transparent cursor-pointer"
            style={{ fontFamily: mono, fontSize: 10, color: 'var(--accent)', border: '1px solid rgb(var(--accent-rgb) / 0.3)', textTransform: 'uppercase', letterSpacing: 1 }}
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
