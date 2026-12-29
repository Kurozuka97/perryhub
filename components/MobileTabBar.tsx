'use client'
import { motion, useReducedMotion } from 'framer-motion'
import { House } from 'lucide-react'
import { QUICK_ACCESS_TABS, TAB_META, VaultTab } from '@/lib/types'
import Icon from './Icon'
import TabGlyph from './TabGlyph'

interface Props {
  onHome: () => void
  onOpenVaultTab: (tab: VaultTab) => void
}

const mono = 'var(--font-mono), monospace'

/**
 * Thumb-reachable floating dock shown on phones on the home screen.
 *
 * It floats over the scrolling home content (blurred translucent top, rounded
 * corners) and its surface fades into the page background (`--bg`) all the
 * way to the bottom edge: the home indicator / safe-area strip is part of the
 * dock, not empty space below the icons. Should iOS ever paint a system strip
 * under the web view, `--bg` matches it (black in AMOLED mode) seamlessly.
 *
 * Active state is an accent pill with a filled glyph; inactive tabs stay
 * monochrome so the current location is obvious at a glance.
 */
export default function MobileTabBar({ onHome, onOpenVaultTab }: Props) {
  const reduceMotion = useReducedMotion()
  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 30, stiffness: 420 }

  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-40 px-3 md:hidden"
      style={{
        paddingLeft: 'max(12px, env(safe-area-inset-left))',
        paddingRight: 'max(12px, env(safe-area-inset-right))',
      }}
    >
      <div
        className="dock-surface pointer-events-auto relative overflow-hidden rounded-t-[26px] border-x border-t border-white/[0.09]"
        style={{
          paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
        }}
      >
        <div className="flex items-stretch gap-1 px-1.5 pt-1.5">
          <button
            type="button"
            onClick={onHome}
            aria-current="page"
            className="press relative flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-[19px] text-accent outline-offset-[-2px]"
          >
            <motion.span
              aria-hidden="true"
              layoutId="dock-active-pill"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={pillTransition}
              className="absolute inset-0 rounded-[19px] bg-accent/[0.13]"
              style={{ boxShadow: 'inset 0 0 0 1px rgb(var(--accent-rgb) / 0.22)' }}
            />
            <Icon icon={House} size="lg" fill="currentColor" className="relative" />
            <span className="relative text-[10px] font-medium uppercase tracking-[0.14em]" style={{ fontFamily: mono }}>
              Home
            </span>
          </button>

          {QUICK_ACCESS_TABS.map((tab) => (
            <motion.button
              key={tab}
              type="button"
              onClick={() => onOpenVaultTab(tab)}
              aria-label={`Open ${TAB_META[tab].label}`}
              whileTap={reduceMotion ? undefined : { scale: 0.94 }}
              transition={reduceMotion ? { duration: 0 } : { type: 'spring', damping: 28, stiffness: 420 }}
              className="flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-[19px] text-white/55 outline-offset-[-2px] transition-colors hover:text-white/80 active:bg-white/[0.07] active:text-white"
            >
              <TabGlyph tab={tab} size={21} />
              <span className="text-[10px] uppercase tracking-[0.14em] text-white/45" style={{ fontFamily: mono }}>
                {TAB_META[tab].shortLabel}
              </span>
            </motion.button>
          ))}
        </div>
      </div>
    </nav>
  )
}
