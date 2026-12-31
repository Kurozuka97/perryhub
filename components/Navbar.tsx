'use client'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ExternalLink, House, UserRound } from 'lucide-react'
import { VaultTab, TAB_META } from '@/lib/types'
import { isPublicHttpUrl } from '@/lib/net'
import Icon from './Icon'
import BrandMark from './BrandMark'
import TabGlyph from './TabGlyph'
import UserAvatar from './UserAvatar'

interface Props {
  onOpenVaultTab: (tab: VaultTab) => void
  frameActive: boolean
  onHome: () => void
  sourceName: string
  sourceStatus: 'idle' | 'loading' | 'live' | 'error'
  frameUrl?: string
  rawUrl?: string
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  perryId: string | null
  /** Chosen profile icon (preset id or uploaded image), rendered in the avatar button. */
  avatar?: string | null
  onOpenSettings: () => void
  /** Vault overlay state, used to highlight the active capsule item on desktop. */
  activeVaultTab?: VaultTab | null
}

type NavKey = 'home' | VaultTab

const CAPSULE_ITEMS: { key: NavKey; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'manga', label: 'Manga' },
  { key: 'anime', label: 'Anime' },
  { key: 'alternative', label: 'Alt' },
  { key: 'iptv', label: 'IPTV' },
  { key: 'mysites', label: 'My Sites' },
]

const mono = 'var(--font-mono), monospace'
const capsuleEdgeMask = 'linear-gradient(to right, transparent 0, #000 8px, #000 calc(100% - 8px), transparent 100%)'

function activeKeyFor(activeVaultTab?: VaultTab | null): NavKey | null {
  if (!activeVaultTab) return 'home'
  if (activeVaultTab === 'manga' || activeVaultTab === 'anime' || activeVaultTab === 'alternative' || activeVaultTab === 'iptv' || activeVaultTab === 'mysites') {
    return activeVaultTab
  }
  return null
}

export default function Navbar({
  onOpenVaultTab, frameActive, onHome, sourceName, sourceStatus,
  frameUrl, rawUrl, authMode, perryId, avatar, onOpenSettings, activeVaultTab,
}: Props) {
  const reduceMotion = useReducedMotion()

  const statusColor = {
    idle: 'rgba(245,245,247,0.35)',
    loading: '#FF9F0A',
    live: 'var(--accent)',
    error: '#FF453A',
  }[sourceStatus]

  const statusLabel = {
    idle: 'Standby',
    loading: 'Loading',
    live: 'Live',
    error: 'Error',
  }[sourceStatus]

  const openInTab = () => {
    const urlToOpen = rawUrl && rawUrl !== '#' ? rawUrl : frameUrl
    if (urlToOpen && isPublicHttpUrl(urlToOpen)) {
      window.open(urlToOpen, '_blank', 'noopener,noreferrer')
    }
  }

  const activeKey = activeKeyFor(activeVaultTab)
  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 32, stiffness: 420 }

  const handleCapsule = (key: NavKey) => {
    if (key === 'home') {
      onHome()
      return
    }
    onOpenVaultTab(key)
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

  return (
    <nav
      aria-label="Main"
      className="relative z-50 shrink-0"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <div className="mx-auto flex min-h-[56px] w-full max-w-7xl items-center justify-between gap-2 px-1 md:min-h-[68px] md:px-5">
        {/* Left: brand or back-in-frame control */}
        {frameActive ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
            <button
              type="button"
              onClick={onHome}
              aria-label="Back to home"
              className="press flex min-h-[44px] shrink-0 items-center gap-1 rounded-full pl-1.5 pr-3.5 text-white/80 hover:bg-white/[0.06] hover:text-white"
            >
              <Icon icon={ChevronLeft} size="md" />
              <span className="text-[14px] font-medium">Home</span>
            </button>
            <div
              role="status"
              aria-label={`Source status: ${statusLabel}`}
              className="flex min-h-[36px] min-w-0 items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.04] px-3"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  background: statusColor,
                  boxShadow: sourceStatus === 'live' ? '0 0 8px rgb(var(--accent-rgb) / 0.8)' : 'none',
                  animation: sourceStatus === 'loading' ? 'pulse 1.2s ease-in-out infinite' : undefined,
                }}
              />
              <span
                className="max-w-[150px] truncate text-[12px] font-medium text-white/70 sm:max-w-[220px]"
                style={{ fontFamily: sourceStatus === 'live' ? undefined : mono }}
              >
                {sourceStatus === 'live' ? sourceName : statusLabel}
              </span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onHome}
            aria-label="Go to home screen"
            className="press flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-full pr-2"
          >
            <BrandMark size={30} />
            <span className="text-[18px] font-semibold leading-none tracking-[-0.02em] text-[#F5F5F7]">
              Perry Hub
            </span>
          </button>
        )}

        {/* Desktop floating glass dock — scrolls with snap when space is tight */}
        {!frameActive && (
          <div className="glass absolute left-1/2 top-1/2 hidden w-[min(35rem,calc(100vw-20rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border border-white/[0.09] shadow-[0_18px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)] md:block">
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
                    className={`press-sm relative flex min-h-[40px] shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[13px] font-medium outline-offset-2 transition-colors lg:px-3.5 ${
                      active ? 'text-[#F5F5F7]' : 'text-white/55 hover:text-white/90'
                    }`}
                  >
                    {active && (
                      <motion.span
                        aria-hidden="true"
                        layoutId="living-room-nav-pill"
                        transition={pillTransition}
                        className="absolute inset-0 rounded-full border border-accent/30 bg-white/[0.10]"
                        style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 0 20px rgb(var(--accent-rgb) / 0.14)' }}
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
        )}

        {/* Right */}
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          {frameActive && frameUrl && (
            <button
              type="button"
              onClick={openInTab}
              aria-label="Open source in a new tab"
              className="press flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.05] text-white/75 hover:bg-white/[0.09] hover:text-white"
            >
              <Icon icon={ExternalLink} size="sm" />
            </button>
          )}
          {avatarButton}
        </div>
      </div>
    </nav>
  )
}
