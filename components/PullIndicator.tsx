'use client'
import { RotateCw } from 'lucide-react'
import { PULL_THRESHOLD } from '@/hooks/usePullToRefresh'
import Icon from './Icon'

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
      <Icon
        icon={RotateCw}
        size="sm"
        className={refreshing ? 'animate-spin-slow' : ''}
        style={{ transform: ready && !refreshing ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s ease' }}
      />
      <span>{refreshing ? 'Refreshing…' : ready ? 'Release to refresh' : 'Pull to refresh'}</span>
    </div>
  )
}
