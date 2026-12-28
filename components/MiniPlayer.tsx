'use client'
import { useRef } from 'react'
import { Channel } from '@/lib/types'
import { useHlsVideo } from '@/hooks/useHlsVideo'

interface Props {
  channel: Channel
  onExpand: () => void
  onClose: () => void
}

const mono = 'var(--font-mono), monospace'

/**
 * Compact docked player that keeps the stream playing while browsing
 * channels. Expanding hands over to the full-screen IPTVPlayer.
 */
export default function MiniPlayer({ channel, onExpand, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const status = useHlsVideo(channel.url, videoRef)

  const dotColor = status === 'playing' ? '#00ff88' : status === 'error' ? '#f87171' : '#ff8c42'
  const statusLabel = status === 'playing' ? 'Live' : status === 'error' ? 'Unavailable' : 'Loading'

  return (
    <div
      role="region"
      aria-label={`Mini player: ${channel.name}`}
      className="card animate-rise overflow-hidden rounded-2xl md:flex"
    >
      {/* Video */}
      <div className="relative aspect-video w-full shrink-0 overflow-hidden bg-black md:aspect-auto md:h-36 md:w-64">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full"
          controls
          autoPlay
          playsInline
          preload="auto"
          {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
          style={{
            background: '#000',
            objectFit: 'contain',
            display: status === 'error' ? 'none' : 'block',
          }}
        />
        {status === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              className="flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-[9.5px] uppercase tracking-[0.16em] text-white/75"
              style={{ fontFamily: mono }}
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff8c42]" />
              Connecting…
            </span>
          </div>
        )}
        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center" role="alert">
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#f87171]" style={{ fontFamily: mono }}>
              Stream unavailable
            </p>
            <p className="text-[10px] leading-snug text-white/40">
              The channel may be offline, HTTP-only, or blocked here.
            </p>
          </div>
        )}
      </div>

      {/* Meta + controls */}
      <div className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            background: dotColor,
            boxShadow: status === 'playing' ? '0 0 8px rgba(0,255,136,0.6)' : 'none',
            animation: status === 'loading' ? 'pulse 1.2s ease-in-out infinite' : undefined,
          }}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-white/90">{channel.name}</p>
          <p className="mt-0.5 truncate text-[9.5px] uppercase tracking-[0.12em] text-white/40" style={{ fontFamily: mono }}>
            {statusLabel}{channel.group ? ` · ${channel.group}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand player to full screen"
          className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-accent/30 bg-accent/10 text-accent"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <line x1="21" y1="3" x2="14" y2="10" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mini player"
          className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/60 hover:text-white"
        >
          <svg width="13" height="13" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  )
}
