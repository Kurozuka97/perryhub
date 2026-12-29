'use client'
import { ChevronLeft, ExternalLink, Lock, UserRound } from 'lucide-react'
import { VaultTab, TAB_META } from '@/lib/types'
import { isPublicHttpUrl } from '@/lib/net'
import Icon from './Icon'

interface Props {
  onOpenVault: () => void
  onOpenVaultTab: (tab: VaultTab) => void
  frameActive: boolean
  onHome: () => void
  sourceName: string
  sourceStatus: 'idle' | 'loading' | 'live' | 'error'
  frameUrl?: string
  rawUrl?: string
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  perryId: string | null
  onOpenSettings: () => void
}

const NAV_TABS: { label: string; tab: VaultTab }[] = ['manga', 'anime', 'alternative', 'iptv'].map(
  (tab) => ({ label: TAB_META[tab as VaultTab].label, tab: tab as VaultTab }),
)

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

export default function Navbar({
  onOpenVault, onOpenVaultTab, frameActive, onHome, sourceName, sourceStatus,
  frameUrl, rawUrl, authMode, perryId, onOpenSettings,
}: Props) {
  const statusColor = {
    idle: 'rgba(255,255,255,0.35)',
    loading: '#ff8c42',
    live: 'var(--accent)',
    error: '#f87171',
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

  const iconButtonClass =
    'press flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/75 hover:text-white'

  return (
    <nav
      aria-label="Main"
      className="glass z-50 shrink-0 border-b border-white/[0.06]"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <div className="mx-auto flex min-h-[56px] w-full max-w-6xl items-center justify-between gap-2 px-1 md:px-5">
        {/* Left */}
        {frameActive ? (
          <button
            type="button"
            onClick={onHome}
            aria-label="Back to home"
            className="press -ml-1 flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-white/80 hover:text-white"
          >
            <Icon icon={ChevronLeft} size="md" />
            <span className="text-[14px] font-medium">Home</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onHome}
            aria-label="Go to home screen"
            className="press flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl pr-2"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-accent/30 bg-accent/15 text-[18px] leading-none text-accent"
              style={{ fontFamily: display }}
            >
              P
            </span>
            <span className="text-[20px] leading-none tracking-[0.18em] text-white/95" style={{ fontFamily: display }}>
              PERRY <span className="text-accent">HUB</span>
            </span>
          </button>
        )}

        {/* Desktop nav tabs */}
        {!frameActive && (
          <div className="hidden items-center gap-1 md:flex">
            {NAV_TABS.map(({ label, tab }) => (
              <button
                type="button"
                key={tab}
                onClick={() => onOpenVaultTab(tab)}
                className="press-sm min-h-[40px] rounded-xl px-3.5 text-[13.5px] text-white/55 transition-colors hover:bg-white/[0.05] hover:text-white"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Right */}
        <div className="flex items-center gap-1.5 md:gap-2">
          {frameActive && (
            <>
              <div
                role="status"
                aria-label={`Source status: ${statusLabel}`}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.04] px-2.5 sm:px-3"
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
                  className="hidden max-w-[120px] truncate text-[10px] uppercase tracking-[0.1em] text-white/60 lg:inline"
                  style={{ fontFamily: mono }}
                >
                  {sourceStatus === 'live' ? sourceName : statusLabel}
                </span>
              </div>

              {frameUrl && (
                <button
                  type="button"
                  onClick={openInTab}
                  aria-label="Open source in a new tab"
                  className={`${iconButtonClass} border-accent/30 bg-accent/10 text-accent`}
                >
                  <Icon icon={ExternalLink} size="sm" />
                </button>
              )}
            </>
          )}

          {/* Account / settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={authMode === 'user' && perryId ? `Open settings for ${perryId}` : 'Open settings (guest)'}
            className="press flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/75 hover:text-white"
          >
            {authMode === 'user' && perryId ? (
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-accent/35 bg-accent/15 text-[15px] leading-none text-accent"
                style={{ fontFamily: display }}
              >
                {perryId.charAt(0).toUpperCase()}
              </span>
            ) : (
              <Icon icon={UserRound} size="md" />
            )}
          </button>

          {/* Desktop Vault button */}
          {!frameActive && (
            <button
              type="button"
              onClick={onOpenVault}
              className="press hidden min-h-[40px] items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-ink md:inline-flex"
            >
              <Icon icon={Lock} size="sm" />
              Vault
            </button>
          )}
        </div>
      </div>
    </nav>
  )
}
