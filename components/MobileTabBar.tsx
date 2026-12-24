'use client'
import { QUICK_ACCESS_TABS, TAB_META, VaultTab } from '@/lib/types'

interface Props {
  onHome: () => void
  onOpenVaultTab: (tab: VaultTab) => void
}

const mono = 'var(--font-mono), monospace'

/** Thumb-reachable bottom navigation shown on phones on the home screen. */
export default function MobileTabBar({ onHome, onOpenVaultTab }: Props) {
  return (
    <nav
      aria-label="Primary"
      className="md:hidden shrink-0 z-40 flex items-stretch"
      style={{
        background: 'rgba(6,13,14,0.98)',
        borderTop: '1px solid rgba(0,201,201,0.1)',
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      <button
        type="button"
        onClick={onHome}
        aria-current="page"
        className="flex-1 min-h-[58px] flex flex-col items-center justify-center gap-1.5 bg-transparent border-0 cursor-pointer text-[#00c9c9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00c9c9]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5 9.5V21h14V9.5" />
        </svg>
        <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase' }}>Home</span>
      </button>

      {QUICK_ACCESS_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          onClick={() => onOpenVaultTab(tab)}
          className="flex-1 min-h-[58px] flex flex-col items-center justify-center gap-1.5 bg-transparent border-0 cursor-pointer text-[rgba(232,245,245,0.55)] active:text-[#e8f5f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00c9c9]"
        >
          <span
            aria-hidden="true"
            style={{ width: 14, height: 14, borderRadius: '50%', background: TAB_META[tab].color, opacity: 0.85, boxShadow: `0 0 10px ${TAB_META[tab].color}33` }}
          />
          <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase' }}>
            {TAB_META[tab].shortLabel}
          </span>
        </button>
      ))}
    </nav>
  )
}
