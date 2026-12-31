'use client'
import { motion, useReducedMotion } from 'framer-motion'
import { House } from 'lucide-react'
import { VaultTab } from '@/lib/types'
import Icon from './Icon'
import TabGlyph from './TabGlyph'

interface Props {
  onHome: () => void
  onOpenVaultTab: (tab: VaultTab) => void
}

type DockItem =
  | { key: 'home'; label: string }
  | { key: VaultTab; label: string; tab: VaultTab }

const DOCK_ITEMS: DockItem[] = [
  { key: 'home', label: 'Home' },
  { key: 'manga', label: 'Manga', tab: 'manga' },
  { key: 'anime', label: 'Anime', tab: 'anime' },
  { key: 'alternative', label: 'Alt', tab: 'alternative' },
  { key: 'iptv', label: 'Live', tab: 'iptv' },
  { key: 'mysites', label: 'My Sites', tab: 'mysites' },
]

/**
 * Floating, horizontally swipeable phone dock shown on the home screen.
 * Home is the active location here; the other items jump straight into their
 * Library section, so the whole row lives in one glass capsule with snap
 * scrolling and faded edges. Hidden while a source is embedded.
 */
export default function MobileTabBar({ onHome, onOpenVaultTab }: Props) {
  const reduceMotion = useReducedMotion()
  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 30, stiffness: 420 }
  const tapTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 28, stiffness: 420 }
  const edgeMask = 'linear-gradient(to right, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%)'

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-40 px-3 md:hidden"
      style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
    >
      <nav aria-label="Primary" className="pointer-events-auto relative mx-auto max-w-[540px]">
        <div
          aria-hidden="true"
          className="absolute -inset-x-1 -top-2 bottom-1 -z-10 rounded-[32px] bg-black/55 blur-xl"
        />
        <div className="glass-strong overflow-hidden rounded-[26px] border border-white/[0.12] shadow-[0_18px_44px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.10)]">
          <div
            className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 items-stretch gap-1 overflow-x-auto overscroll-x-contain px-4 py-1.5"
            style={{
              WebkitOverflowScrolling: 'touch',
              scrollbarWidth: 'none',
              maskImage: edgeMask,
              WebkitMaskImage: edgeMask,
            }}
          >
            {DOCK_ITEMS.map((item) => {
              const isHome = item.key === 'home'
              return (
                <motion.button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (isHome) onHome()
                    else onOpenVaultTab(item.tab)
                  }}
                  aria-label={isHome ? undefined : `Open ${item.label}`}
                  aria-current={isHome ? 'page' : undefined}
                  whileTap={reduceMotion ? undefined : { scale: 0.94 }}
                  transition={tapTransition}
                  className={`press relative flex min-h-[60px] w-[82px] shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[20px] outline-offset-[-2px] transition-colors ${
                    isHome ? 'text-[#F5F5F7]' : 'text-white/55 hover:text-white/85'
                  }`}
                >
                  {isHome && (
                    <motion.span
                      aria-hidden="true"
                      layoutId="mobile-dock-active-pill"
                      transition={pillTransition}
                      className="absolute inset-0 rounded-[20px] border border-accent/30 bg-white/[0.09]"
                      style={{
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 0 22px rgb(var(--accent-rgb) / 0.16)',
                      }}
                    />
                  )}
                  <span className={`relative ${isHome ? 'text-accent' : 'text-white/55'}`}>
                    {isHome ? (
                      <Icon icon={House} size="lg" fill="currentColor" />
                    ) : (
                      <TabGlyph tab={item.tab} size={22} filled={false} />
                    )}
                  </span>
                  <span
                    className={`relative whitespace-nowrap text-[10px] leading-none tracking-[-0.01em] ${
                      isHome ? 'font-semibold text-[#F5F5F7]' : 'font-medium text-white/45'
                    }`}
                  >
                    {item.label}
                  </span>
                </motion.button>
              )
            })}
          </div>
        </div>
      </nav>
    </div>
  )
}
