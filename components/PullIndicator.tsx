'use client'
import { RotateCw } from 'lucide-react'
import { PULL_THRESHOLD } from '@/hooks/usePullToRefresh'
import Icon from './Icon'

/** Visual indicator for the pull-to-refresh gesture (Home + Library). */
export default function PullIndicator({ pull, refreshing }: { pull: number; refreshing: boolean }) {
  if (pull <= 0 && !refreshing) return null
  const ready = pull >= PULL_THRESHOLD

  return (
    <div
      aria-live="polite"
      className="flex items-center justify-center gap-2 overflow-hidden text-[12px] font-medium"
      style={{
        height: refreshing ? 44 : Math.max(0, pull),
        color: refreshing || ready ? 'var(--accent)' : 'rgba(245,245,247,0.45)',
      }}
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
