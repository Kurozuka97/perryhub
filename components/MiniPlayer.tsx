'use client'
import { useRef } from 'react'
import { Maximize2, X } from 'lucide-react'
import { Channel } from '@/lib/types'
import { useHlsVideo } from '@/hooks/useHlsVideo'
import CaptionControl from './CaptionControl'
import Icon from './Icon'

interface Props {
  channel: Channel
  onExpand: () => void
  onClose: () => void
}

const mono = 'var(--font-mono), monospace'

/**
 * Floating picture-in-picture player that keeps the stream playing while
 * browsing channels. Expanding hands over to the full-screen IPTVPlayer.
 */
export default function MiniPlayer({ channel, onExpand, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const status = useHlsVideo(channel.url, videoRef)

  const onAir = status === 'playing'
  const dotColor = onAir ? '#FF453A' : status === 'error' ? '#FF6961' : '#FF9F0A'
  const statusLabel = onAir ? 'ON AIR' : status === 'error' ? 'OFF AIR' : 'TUNING IN'

  return (
    <div
      role="region"
      aria-label={`Mini player: ${channel.name}`}
      className="iptv-mini-player glass-panel animate-rise overflow-hidden rounded-[22px] shadow-tv md:flex"
    >
      {/* Video */}
      <div className="iptv-mini-video relative aspect-video max-h-[22dvh] w-full shrink-0 overflow-hidden bg-black md:aspect-auto md:h-36 md:w-64">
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
        {onAir && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5 rounded-full border border-[#FF453A]/45 bg-black/70 px-2 py-0.5 backdrop-blur-md"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF453A] shadow-[0_0_8px_#FF453A]" />
            <span className="text-[9.5px] font-semibold tracking-[0.08em] text-[#FF8A80]" style={{ fontFamily: mono }}>
              ON AIR
            </span>
          </span>
        )}
        {status === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="glass flex items-center gap-2 rounded-full border border-white/[0.1] px-3 py-1.5 text-[11px] font-medium text-white/75">
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF9F0A]" />
              Connecting…
            </span>
          </div>
        )}
        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center" role="alert">
            <p className="text-[11px] font-semibold tracking-[0.1em] text-[#FF6961]" style={{ fontFamily: mono }}>
              OFF AIR
            </p>
            <p className="text-[11.5px] leading-snug text-white/45">
              The channel may be offline, HTTP-only, or blocked here.
            </p>
          </div>
        )}
      </div>

      {/* Meta + controls */}
      <div className="flex min-w-0 flex-1 items-center gap-2 px-3.5 py-3">
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            background: dotColor,
            boxShadow: onAir ? '0 0 8px rgba(255,69,58,0.8)' : 'none',
            animation: status === 'loading' ? 'pulse 1.2s ease-in-out infinite' : undefined,
          }}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#F5F5F7]">{channel.name}</p>
          <p className="mt-0.5 truncate text-[10.5px] text-white/40" style={{ fontFamily: mono }}>
            {statusLabel}{channel.group ? ` · ${channel.group}` : ''}
          </p>
        </div>

        {status !== 'error' && <CaptionControl key={channel.url} videoRef={videoRef} />}
        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand player to full screen"
          className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-accent/15 text-accent"
        >
          <Icon icon={Maximize2} size="md" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close mini player"
          className="press glass flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.09] text-white/65 hover:text-white"
        >
          <Icon icon={X} size="sm" />
        </button>
      </div>
    </div>
  )
}
