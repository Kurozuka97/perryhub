'use client'
import { motion, useReducedMotion } from 'framer-motion'
import { House, Library } from 'lucide-react'
import { VaultTab } from '@/lib/types'
import Icon from './Icon'
import TabGlyph from './TabGlyph'

interface Props {
  onHome: () => void
  onOpenVaultTab: (tab: VaultTab) => void
  onOpenVault: () => void
}

const CONTINUE_TABS: { tab: VaultTab; label: string }[] = [
  { tab: 'manga', label: 'Manga' },
  { tab: 'anime', label: 'Anime' },
  { tab: 'alternative', label: 'Alt' },
  { tab: 'iptv', label: 'Live' },
]

/**
 * Full-width frosted bottom tab bar shown on phones on the home screen.
 * Home is the active location here; the other tabs jump straight into their
 * Library section. The bar sits over the scrolling content and carries the
 * home-indicator safe area as part of its blurred surface.
 */
export default function MobileTabBar({ onHome, onOpenVaultTab, onOpenVault }: Props) {
  const reduceMotion = useReducedMotion()
  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 30, stiffness: 420 }

  return (
    <nav
      aria-label="Primary"
      className="glass-strong absolute inset-x-0 bottom-0 z-40 border-t border-white/[0.08] md:hidden"
      style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}
    >
      <div className="flex items-stretch gap-0.5 px-1.5 pt-1.5">
        <button
          type="button"
          onClick={onHome}
          aria-current="page"
          className="press relative flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 text-[#F5F5F7] outline-offset-[-2px]"
        >
          <motion.span
            aria-hidden="true"
            layoutId="mobile-tab-active-pill"
            transition={pillTransition}
            className="absolute inset-x-1 inset-y-0.5 rounded-[16px] bg-white/[0.08]"
            style={{ boxShadow: 'inset 0 0 0 1px rgb(var(--accent-rgb) / 0.24)' }}
          />
          <span className="relative text-accent">
            <Icon icon={House} size="lg" fill="currentColor" />
          </span>
          <span className="relative text-[10px] font-semibold tracking-[-0.01em]">Home</span>
        </button>

        {CONTINUE_TABS.map(({ tab, label }) => (
          <motion.button
            key={tab}
            type="button"
            onClick={() => onOpenVaultTab(tab)}
            aria-label={`Open ${tab === 'iptv' ? 'IPTV' : label}`}
            whileTap={reduceMotion ? undefined : { scale: 0.94 }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', damping: 28, stiffness: 420 }}
            className="press-sm flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[16px] text-white/55 outline-offset-[-2px] transition-colors hover:text-white/80 active:bg-white/[0.06]"
          >
            <TabGlyph tab={tab} size={21} />
            <span className="text-[10px] font-medium tracking-[-0.01em] text-white/50">{label}</span>
          </motion.button>
        ))}

        <motion.button
          type="button"
          onClick={onOpenVault}
          aria-label="Open Vault"
          whileTap={reduceMotion ? undefined : { scale: 0.94 }}
          transition={reduceMotion ? { duration: 0 } : { type: 'spring', damping: 28, stiffness: 420 }}
          className="press-sm flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[16px] text-white/55 outline-offset-[-2px] transition-colors hover:text-white/80 active:bg-white/[0.06]"
        >
          <Icon icon={Library} size="lg" />
          <span className="text-[10px] font-medium tracking-[-0.01em] text-white/50">Vault</span>
        </motion.button>
      </div>
    </nav>
  )
}
