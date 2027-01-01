'use client'
import { motion, useReducedMotion } from 'framer-motion'
import { ExternalLink, Globe2, House, LoaderCircle, RotateCw, UserRound, X } from 'lucide-react'
import { Destination } from '@/lib/types'
import { isPublicHttpUrl } from '@/lib/net'
import Icon from './Icon'
import BrandMark from './BrandMark'
import TabGlyph from './TabGlyph'
import UserAvatar from './UserAvatar'

interface Props {
  /** Switches the main page to a dock destination. */
  onNavigate: (destination: Destination) => void
  frameActive: boolean
  onHome: () => void
  sourceName: string
  sourceStatus: 'idle' | 'loading' | 'live' | 'error'
  frameUrl?: string
  rawUrl?: string
  onCloseFrame: () => void
  onReloadFrame: () => void
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  perryId: string | null
  /** Chosen profile icon (preset id or uploaded image), rendered in the avatar button. */
  avatar?: string | null
  onOpenSettings: () => void
  /** Current page destination, used to highlight the active capsule item. */
  activeKey: Destination
  mobileDock: React.ReactNode
}

const CAPSULE_ITEMS: { key: Destination; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'manga', label: 'Manga' },
  { key: 'anime', label: 'Anime' },
  { key: 'alternative', label: 'Alt' },
  { key: 'iptv', label: 'IPTV' },
  { key: 'mysites', label: 'My Sites' },
]

const capsuleEdgeMask = 'linear-gradient(to right, transparent 0, #000 8px, #000 calc(100% - 8px), transparent 100%)'

export default function Navbar({
  onNavigate, frameActive, onHome, sourceName, sourceStatus,
  frameUrl, rawUrl, onCloseFrame, onReloadFrame, authMode, perryId, avatar, onOpenSettings, activeKey, mobileDock,
}: Props) {
  const reduceMotion = useReducedMotion()

  const openInTab = () => {
    const urlToOpen = rawUrl && rawUrl !== '#' ? rawUrl : frameUrl
    if (urlToOpen && isPublicHttpUrl(urlToOpen)) {
      window.open(urlToOpen, '_blank', 'noopener,noreferrer')
    }
  }

  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 32, stiffness: 420 }

  const handleCapsule = (key: Destination) => {
    if (key === 'home') onHome()
    else onNavigate(key)
  }

  const hasCustomAvatar = (avatar || '').startsWith('preset:') || (avatar || '').startsWith('data:image/')
  const avatarButton = (
    <button
      type="button"
      onClick={onOpenSettings}
      aria-label={authMode === 'user' && perryId ? `Open settings for ${perryId}` : 'Open settings (guest)'}
      className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.05] text-white/75 hover:bg-white/[0.09] hover:text-white"
    >
      {hasCustomAvatar ? (
        <UserAvatar avatar={avatar} isUser={false} size={36} shape="circle" />
      ) : authMode === 'user' && perryId ? (
        <BrandMark size={28} />
      ) : (
        <Icon icon={UserRound} size="md" />
      )}
    </button>
  )

  if (frameActive) {
    const url = rawUrl || frameUrl || ''
    const host = isPublicHttpUrl(url) ? new URL(url).hostname : ''
    const loading = sourceStatus === 'loading'
    const control = 'press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-40'
    return (
      <nav aria-label="Embedded browser" className="embedded-toolbar order-last z-50 shrink-0 border-t border-white/10 bg-[#111114] md:order-first md:border-b md:border-t-0">
        <div
          className="mx-auto flex max-w-4xl items-center gap-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] md:pt-[max(0.375rem,env(safe-area-inset-top))] md:pb-1.5"
        >
          <button type="button" onClick={onCloseFrame} aria-label="Close embedded viewer" className={control}>
            <Icon icon={X} size="md" />
          </button>
          <div title={url} className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] pl-3">
            <span aria-hidden="true" className={loading ? 'shrink-0 text-accent motion-safe:animate-spin' : 'shrink-0 text-white/55'}>
              <Icon icon={loading ? LoaderCircle : Globe2} size="sm" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] font-medium leading-tight text-white/55">{sourceName}</p>
              <p className="truncate text-[13px] font-semibold leading-tight text-white/90">{host}</p>
            </div>
            <button type="button" onClick={onReloadFrame} disabled={loading} aria-label="Reload source" className={control}>
              <Icon icon={RotateCw} size="sm" />
            </button>
          </div>
          <button type="button" onClick={openInTab} aria-label="Open source in a new tab" className={control}>
            <Icon icon={ExternalLink} size="sm" />
          </button>
          {avatarButton}
        </div>
      </nav>
    )
  }

  return (
    <nav
      aria-label="Main"
      className="main-navbar z-50 shrink-0"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <div className="main-nav-row mx-auto flex min-h-[56px] w-full max-w-7xl items-center justify-between gap-2 px-1 md:min-h-[68px] md:px-5">
          <button
            type="button"
            onClick={onHome}
            aria-label="Go to home screen"
            className="main-nav-brand press flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-full pr-2"
          >
            <BrandMark size={30} />
            <span className="whitespace-nowrap text-[18px] font-semibold leading-[1.2] tracking-[0.01em] text-[#F5F5F7] [word-spacing:0.08em]">
              Perry Hub
            </span>
          </button>

        {/* Desktop floating glass dock — scrolls with snap when space is tight */}
          <div className="desktop-dock glass mx-auto hidden min-w-0 flex-[0_1_35rem] overflow-hidden rounded-full border border-white/[0.09] shadow-[0_18px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)] md:block">
            <div
              className="no-scrollbar flex snap-x snap-mandatory scroll-px-2 items-center gap-0.5 overflow-x-auto overscroll-x-contain p-2"
              style={{
                WebkitOverflowScrolling: 'touch',
                scrollbarWidth: 'none',
                maskImage: capsuleEdgeMask,
                WebkitMaskImage: capsuleEdgeMask,
              }}
            >
              {CAPSULE_ITEMS.map(({ key, label }) => {
                const active = activeKey === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCapsule(key)}
                    aria-current={active ? 'page' : undefined}
                    className={`press-sm relative flex min-h-[44px] flex-1 shrink-0 snap-start items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[13px] font-medium outline-offset-2 transition-colors lg:px-3.5 ${
                      active ? 'text-[#F5F5F7]' : 'text-white/55 hover:text-white/90'
                    }`}
                  >
                    {active && (
                      <motion.span
                        aria-hidden="true"
                        layoutId="living-room-nav-pill"
                        transition={pillTransition}
                        className="absolute inset-0 rounded-full border border-accent/40"
                        style={{
                          background: 'linear-gradient(180deg, rgb(var(--accent-rgb) / 0.24), rgb(var(--accent-rgb) / 0.10))',
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 0 20px rgb(var(--accent-rgb) / 0.18)',
                        }}
                      />
                    )}
                    <span className={`relative ${active ? 'text-accent' : 'text-white/45'}`}>
                      {key === 'home' ? (
                        <Icon icon={House} size="sm" fill={active ? 'currentColor' : 'none'} />
                      ) : (
                        <TabGlyph tab={key} size={14} filled={active} />
                      )}
                    </span>
                    <span className="relative">{label}</span>
                  </button>
                )
              })}
            </div>
          </div>

        {mobileDock}
        {/* Right */}
        <div className="main-nav-settings flex shrink-0 items-center gap-1.5 md:gap-2">
          {avatarButton}
        </div>
      </div>
    </nav>
  )
}
