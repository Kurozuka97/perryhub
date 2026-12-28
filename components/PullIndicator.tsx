'use client'
import { PULL_THRESHOLD } from '@/hooks/usePullToRefresh'

const mono = 'var(--font-mono), monospace'

/** Visual indicator for the pull-to-refresh gesture (Home + Vault). */
export default function PullIndicator({ pull, refreshing }: { pull: number; refreshing: boolean }) {
  if (pull <= 0 && !refreshing) return null
  const ready = pull >= PULL_THRESHOLD

  return (
    <div
      aria-live="polite"
      className="flex items-center justify-center gap-2 overflow-hidden text-[10px] uppercase tracking-[0.16em] text-white/45"
      style={{ height: refreshing ? 44 : Math.max(0, pull), fontFamily: mono }}
    >
      <svg
        className={refreshing ? 'animate-spin-slow' : ''}
        style={{ transform: ready && !refreshing ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s ease' }}
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        <polyline points="21 3 21 9 15 9" />
      </svg>
      <span>{refreshing ? 'Refreshing…' : ready ? 'Release to refresh' : 'Pull to refresh'}</span>
    </div>
  )
}
