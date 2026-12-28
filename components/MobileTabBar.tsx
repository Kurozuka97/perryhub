'use client'
import { QUICK_ACCESS_TABS, TAB_META, VaultTab } from '@/lib/types'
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
 */
export default function MobileTabBar({ onHome, onOpenVaultTab }: Props) {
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
            className="press flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-[19px] bg-accent/[0.13] text-accent outline-offset-[-2px]"
            style={{ boxShadow: 'inset 0 0 0 1px rgb(var(--accent-rgb) / 0.22)' }}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 10.5L12 3l9 7.5" />
              <path d="M5 9.5V21h14V9.5" />
            </svg>
            <span className="text-[9.5px] uppercase tracking-[0.14em]" style={{ fontFamily: mono }}>Home</span>
          </button>

          {QUICK_ACCESS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => onOpenVaultTab(tab)}
              aria-label={`Open ${TAB_META[tab].label}`}
              className="press flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-[19px] outline-offset-[-2px] transition-colors active:bg-white/[0.07] active:text-white"
            >
              <span aria-hidden="true" style={{ color: TAB_META[tab].color }}>
                <TabGlyph tab={tab} size={21} />
              </span>
              <span className="text-[9.5px] uppercase tracking-[0.14em] text-white/55" style={{ fontFamily: mono }}>
                {TAB_META[tab].shortLabel}
              </span>
            </button>
          ))}
        </div>
      </div>
    </nav>
  )
}
