'use client'
import { QUICK_ACCESS_TABS, TAB_META, VaultTab } from '@/lib/types'
import TabGlyph from './TabGlyph'

interface Props {
  onHome: () => void
  onOpenVaultTab: (tab: VaultTab) => void
}

const mono = 'var(--font-mono), monospace'

/** Thumb-reachable floating glass navigation shown on phones on the home screen. */
export default function MobileTabBar({ onHome, onOpenVaultTab }: Props) {
  return (
    <nav
      aria-label="Primary"
      className="glass z-40 shrink-0 border-t border-white/[0.07] md:hidden"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      <div className="flex items-stretch gap-0.5 px-2 pb-1 pt-1.5">
        <button
          type="button"
          onClick={onHome}
          aria-current="page"
          className="press flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-xl text-accent outline-offset-[-2px]"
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
            className="press flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-xl outline-offset-[-2px] active:text-white"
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
    </nav>
  )
}
