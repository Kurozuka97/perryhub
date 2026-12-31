'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, X } from 'lucide-react'
import { useDialog } from '@/hooks/useDialog'
import { useHlsVideo } from '@/hooks/useHlsVideo'
import CaptionControl from './CaptionControl'
import Icon from './Icon'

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
  const status = useHlsVideo(mounted ? url : null, videoRef)

  // Portaled to document.body so the fixed overlay is never affected by a
  // transformed/animating ancestor inside the app shell.
  useEffect(() => {
    setMounted(true)
  }, [])

  // Escape closes the player; focus moves in and is restored on close.
  useDialog(true, onClose, containerRef)

  if (!mounted) return null

  const onAir = status === 'playing'
  const bugLabel = onAir ? 'ON AIR' : status === 'error' ? 'OFF AIR' : 'TUNING IN'
  const bugColor = onAir ? '#FF453A' : status === 'error' ? '#FF6961' : '#FF9F0A'

  return createPortal(
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${name}`}
      tabIndex={-1}
      className="fixed inset-0 z-[200] flex flex-col bg-black outline-none"
      style={{ width: '100%' }}
    >
      {/* Header */}
      <div
        className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-2 md:px-6"
        style={{
          background: 'rgba(8,8,10,0.92)',
          WebkitBackdropFilter: 'blur(24px) saturate(160%)',
          backdropFilter: 'blur(24px) saturate(160%)',
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          {/* ON AIR channel bug */}
          <span
            className="flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1"
            style={{
              borderColor: `${bugColor}55`,
              background: `${bugColor}1c`,
            }}
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{
                background: bugColor,
                boxShadow: onAir ? `0 0 8px ${bugColor}` : 'none',
                animation: status === 'loading' ? 'pulse 1.2s ease-in-out infinite' : undefined,
              }}
            />
            <span
              aria-live="polite"
              className="text-[10px] font-semibold tracking-[0.08em]"
              style={{ color: bugColor }}
            >
              {bugLabel}
            </span>
          </span>
          <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#F5F5F7]">
            {name}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {status !== 'error' && <CaptionControl key={url} videoRef={videoRef} />}
          <button
            type="button"
            onClick={onClose}
            className="press glass flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/[0.1] px-4 text-[13px] font-medium text-white/80 hover:text-white"
          >
            <Icon icon={X} size="sm" />
            Back
          </button>
        </div>
      </div>

      {/* Error State */}
      {status === 'error' && (
        <div
          className="app-shell absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 text-center"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          role="alert"
        >
          <div className="glass flex h-16 w-16 items-center justify-center rounded-full text-[#FF6961]">
            <Icon icon={CircleAlert} size="lg" />
          </div>
          <p
            className="mt-1 text-[11px] font-semibold tracking-[0.12em] text-[#FF6961]"
            style={{ fontFamily: mono }}
          >
            OFF AIR
          </p>
          <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
            Stream unavailable
          </h2>
          <p className="text-[14px] font-medium text-white/55">{name}</p>
          <p className="max-w-[300px] text-[13px] leading-relaxed text-white/40">
            The channel may be offline, HTTP-only, or blocked in your browser.
          </p>
          <button type="button" onClick={onClose} className="btn-primary press mt-3 px-6 text-[14px]">
            Go back
          </button>
        </div>
      )}

      {/* Video — flex-1 keeps controls clear of the home indicator / toolbar */}
      <video
        ref={videoRef}
        className="min-h-0 w-full flex-1"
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
