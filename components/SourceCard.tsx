'use client'
import { Source, VaultTab, TAB_META } from '@/lib/types'
import { useState, useEffect, useRef, useCallback, memo } from 'react'
import { checkSourceHealth, recheckSourceHealth, SourceHealthStatus } from '@/lib/source-health'
import { getValidSourceUrl, cleanSourceName } from '@/lib/source-utils'
import { domainOf, timeAgoShort } from '@/lib/format'
import SourceIcon from './SourceIcon'

interface Props {
  source: Source
  index: number
  /** Vault section; cards probe health on scroll. Bookmarks pass no tab. */
  tab?: VaultTab
  variant?: 'grid' | 'list'
  /** Opens the source detail sheet. */
  onOpen: (source: Source, tab?: VaultTab) => void
  onBookmark?: (source: Source) => void
  bookmarked?: boolean
  /** Bumped by the Vault's “Re-test all” button to force visible cards to re-check. */
  healthEpoch?: number
}

const mono = 'var(--font-mono), monospace'

const BADGE: Record<SourceHealthStatus, { dot: string; text: string; label: string }> = {
  checking: { dot: '#60a5fa', text: 'rgba(238,247,247,0.55)', label: 'Checking…' },
  ok:       { dot: '#4ade80', text: '#4ade80', label: 'Works directly' },
  slow:     { dot: '#fb923c', text: '#fb923c', label: 'Slow response' },
  blocked:  { dot: '#facc15', text: '#facc15', label: 'Needs new tab' },
  dead:     { dot: '#f87171', text: '#f87171', label: 'Dead link' },
}

// Tight grid cards use short labels so the age and recheck button still fit.
const SHORT_LABEL: Record<SourceHealthStatus, string> = {
  checking: 'Checking…',
  ok: 'Direct OK',
  slow: 'Slow',
  blocked: 'New tab',
  dead: 'Dead',
}

function HealthBadge({
  status,
  checkedAt,
  onRecheck,
  compact = false,
}: {
  status: SourceHealthStatus
  checkedAt: number | null
  onRecheck: () => void
  compact?: boolean
}) {
  const b = BADGE[status]
  const age = checkedAt && status !== 'checking' ? timeAgoShort(checkedAt) : ''
  return (
    <div className="mt-2 flex items-center gap-1.5">
      <span
        aria-hidden="true"
        style={{
          width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
          background: b.dot,
          animation: status === 'checking' ? 'pulse 1.2s ease-in-out infinite' : undefined,
        }}
      />
      <span
        aria-live="polite"
        className="truncate text-[9.5px] uppercase tracking-[0.08em]"
        style={{ fontFamily: mono, color: b.text }}
      >
        {compact ? SHORT_LABEL[status] : b.label}
        {age ? <span className="text-white/30"> · {age}</span> : null}
      </span>
      {status !== 'checking' && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); onRecheck() }}
          aria-label={`Recheck ${b.label} source`}
          className="-my-2 -mr-2 ml-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-transparent opacity-60 hover:opacity-100"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={b.text} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M23 4v6h-6" />
            <path d="M1 20v-6h6" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
        </button>
      )}
    </div>
  )
}

function BookmarkButton({
  name, bookmarked, onBookmark, className = '',
}: {
  name: string
  bookmarked: boolean
  onBookmark: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onBookmark() }}
      aria-label={bookmarked ? `Remove ${name} from bookmarks` : `Add ${name} to bookmarks`}
      aria-pressed={bookmarked}
      className={`press absolute z-10 flex h-11 w-11 items-center justify-center rounded-full ${className}`}
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 items-center justify-center rounded-full border"
        style={{
          background: bookmarked ? 'rgb(var(--accent-rgb) / 0.2)' : 'rgba(0,0,0,0.38)',
          borderColor: bookmarked ? 'rgb(var(--accent-rgb) / 0.6)' : 'rgba(255,255,255,0.12)',
        }}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill={bookmarked ? 'var(--accent)' : 'none'} stroke={bookmarked ? 'var(--accent)' : 'rgba(255,255,255,0.75)'} strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      </span>
    </button>
  )
}

function SourceCard({
  source,
  index,
  tab,
  variant = 'grid',
  onOpen,
  onBookmark,
  bookmarked = false,
  healthEpoch = 0,
}: Props) {
  const url = getValidSourceUrl(source) || '#'
  const name = cleanSourceName(source.name)
  const domain = domainOf(url === '#' ? '' : url)
  const [health, setHealth] = useState<SourceHealthStatus | null>(null)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const startedRef = useRef(false)
  const epochRef = useRef(healthEpoch)
  const meta = tab ? TAB_META[tab] : null
  // Only catalogue sections probe health through the proxy; bookmarks and
  // user-added sites open directly anyway (no reachability badge needed).
  const probeHealth = tab === 'manga' || tab === 'anime' || tab === 'alternative'

  const runCheck = useCallback(
    (force: boolean) => {
      setHealth('checking')
      const onResult = (status: SourceHealthStatus, at?: number) => {
        setHealth(status)
        if (status !== 'checking' && typeof at === 'number') setCheckedAt(at)
      }
      if (force) recheckSourceHealth(url, onResult)
      else checkSourceHealth(url, onResult)
    },
    [url],
  )

  const handleRecheck = () => runCheck(true)

  // Health checks fire only when the card scrolls into view — never for
  // off-screen cards (opening a tab with 1k sources would otherwise issue
  // hundreds of upstream fetches at once).
  useEffect(() => {
    if (!probeHealth || startedRef.current) return
    const el = rootRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          startedRef.current = true
          observer.disconnect()
          runCheck(false)
        }
      },
      { rootMargin: '240px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [probeHealth, runCheck])

  // “Re-test all”: cards already being tracked re-probe on every epoch bump.
  useEffect(() => {
    if (epochRef.current === healthEpoch) return
    epochRef.current = healthEpoch
    if (startedRef.current) runCheck(true)
  }, [healthEpoch, runCheck])

  const delay = { animationDuration: '0.22s', animationDelay: `${Math.min(index * 0.018, 0.36)}s` }

  if (variant === 'list') {
    return (
      <div
        ref={rootRef}
        className="animate-rise relative"
        style={delay}
      >
        <button
          type="button"
          onClick={() => onOpen(source, tab)}
          className="press-sm card flex min-h-[68px] w-full items-center gap-3 rounded-2xl py-2.5 pl-3 pr-12 text-left outline-offset-[-2px]"
        >
          <SourceIcon
            pkg={source.pkg}
            iconUrl={source.iconUrl}
            url={url === '#' ? undefined : url}
            emoji={source.emoji}
            name={name}
            size={42}
            radius={12}
            tint={meta ? `${meta.color}1f` : undefined}
            fg={meta?.color}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold leading-snug text-white/90">{name}</span>
            <span className="mt-0.5 block truncate text-[10.5px] text-white/45" style={{ fontFamily: mono }}>
              {domain}
              {source.lang ? ` · ${source.lang.toUpperCase()}` : ''}
            </span>
            {health && (
              <HealthBadge status={health} checkedAt={checkedAt} onRecheck={handleRecheck} />
            )}
          </span>
          {source.nsfw ? (
            <span
              className="shrink-0 rounded-md border border-[#ff8c42]/30 bg-[#ff8c42]/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#ff8c42]"
              style={{ fontFamily: mono }}
            >
              18+
            </span>
          ) : null}
        </button>
        {onBookmark && (
          <BookmarkButton
            name={name}
            bookmarked={bookmarked}
            onBookmark={() => onBookmark(source)}
            className="right-1 top-1/2 -translate-y-1/2"
          />
        )}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="animate-rise group relative h-full" style={delay}>
      <button
        type="button"
        onClick={() => onOpen(source, tab)}
        className="press-sm card flex h-full min-h-[152px] w-full flex-col rounded-2xl p-3.5 text-left outline-offset-[-2px]"
      >
        <div className="flex items-start gap-3 pr-7">
          <SourceIcon
            pkg={source.pkg}
            iconUrl={source.iconUrl}
            url={url === '#' ? undefined : url}
            emoji={source.emoji}
            name={name}
            size={44}
            radius={12}
            tint={meta ? `${meta.color}1f` : undefined}
            fg={meta?.color}
          />
          <span className="min-w-0 flex-1 pt-0.5">
            <span className="line-clamp-2 block text-[13.5px] font-semibold leading-snug text-white/90">{name}</span>
          </span>
        </div>

        <p className="mt-2.5 truncate text-[10.5px] text-white/45" style={{ fontFamily: mono }}>{domain}</p>

        {health && <HealthBadge status={health} checkedAt={checkedAt} onRecheck={handleRecheck} compact />}

        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span
            className="rounded-md border border-white/[0.06] bg-white/[0.05] px-2 py-0.5 text-[9.5px] uppercase tracking-[0.12em] text-white/60"
            style={{ fontFamily: mono }}
          >
            {source.lang || (tab === 'mysites' ? 'Site' : 'N/A')}
          </span>
          {source.nsfw ? (
            <span
              className="rounded-md border border-[#ff8c42]/30 bg-[#ff8c42]/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#ff8c42]"
              style={{ fontFamily: mono }}
            >
              18+
            </span>
          ) : source.version ? (
            <span className="text-[9.5px] text-white/30" style={{ fontFamily: mono }}>v{source.version}</span>
          ) : null}
        </div>
      </button>

      {onBookmark && (
        <BookmarkButton
          name={name}
          bookmarked={bookmarked}
          onBookmark={() => onBookmark(source)}
          className="right-1.5 top-1.5"
        />
      )}
    </div>
  )
}

export default memo(SourceCard)
