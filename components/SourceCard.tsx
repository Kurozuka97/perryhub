'use client'
import { Source, VaultTab } from '@/lib/types'
import { useState, useEffect, useRef, useCallback, memo } from 'react'
import { checkSourceHealth, recheckSourceHealth, SourceHealthStatus } from '@/lib/source-health'
import { getValidSourceUrl, cleanSourceName } from '@/lib/source-utils'
import { domainOf, timeAgoShort } from '@/lib/format'
import { SITE_ICON_SIZES } from '@/lib/site-icon'
import { Bookmark, RefreshCw } from 'lucide-react'
import Icon from './Icon'
import CoverField from './CoverField'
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
  checking: { dot: '#8FB0FF', text: 'rgba(245,245,247,0.55)', label: 'Checking…' },
  ok:       { dot: '#30D158', text: '#30D158', label: 'Works directly' },
  slow:     { dot: '#FF9F0A', text: '#FF9F0A', label: 'Slow response' },
  blocked:  { dot: '#FFD60A', text: '#FFD60A', label: 'Needs new tab' },
  dead:     { dot: '#FF453A', text: '#FF453A', label: 'Dead link' },
}

// Tight poster cards use short labels so the status still fits under the cover.
const SHORT_LABEL: Record<SourceHealthStatus, string> = {
  checking: 'Checking…',
  ok: 'Direct OK',
  slow: 'Slow',
  blocked: 'New tab',
  dead: 'Dead',
}

function HealthInfo({
  status,
  checkedAt,
  compact = false,
}: {
  status: SourceHealthStatus
  checkedAt: number | null
  compact?: boolean
}) {
  const b = BADGE[status]
  const age = checkedAt && status !== 'checking' ? timeAgoShort(checkedAt) : ''
  return (
    <>
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{
          background: b.dot,
          boxShadow: status === 'ok' ? `0 0 8px ${b.dot}99` : 'none',
          animation: status === 'checking' ? 'pulse 1.2s ease-in-out infinite' : undefined,
        }}
      />
      <span
        aria-live="polite"
        className="truncate text-[10.5px] font-medium leading-none"
        style={{ color: b.text }}
      >
        {compact ? SHORT_LABEL[status] : b.label}
        {age && !compact ? <span className="text-white/30"> · {age}</span> : null}
      </span>
    </>
  )
}

function HealthRecheck({
  status,
  onRecheck,
}: {
  status: SourceHealthStatus
  onRecheck: () => void
}) {
  if (status === 'checking') return null
  const b = BADGE[status]
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        onRecheck()
      }}
      aria-label={`Recheck ${b.label} source`}
      className="press -my-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/50 hover:bg-white/[0.06] hover:text-white"
    >
      <Icon icon={RefreshCw} size="xs" style={{ color: b.text }} />
    </button>
  )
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
  return (
    <div className="flex min-h-[24px] items-center gap-1.5">
      <HealthInfo status={status} checkedAt={checkedAt} compact={compact} />
      {/* Grid cards are too narrow for the recheck control — the Vault's
          “Re-test health” chip and the detail sheet handle rechecks there. */}
      {!compact && <HealthRecheck status={status} onRecheck={onRecheck} />}
    </div>
  )
}

function BookmarkButton({
  name,
  bookmarked,
  onBookmark,
  className = '',
  inline = false,
}: {
  name: string
  bookmarked: boolean
  onBookmark: () => void
  className?: string
  inline?: boolean
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onBookmark()
      }}
      aria-label={bookmarked ? `Remove ${name} from bookmarks` : `Add ${name} to bookmarks`}
      aria-pressed={bookmarked}
      className={`press z-20 flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-offset-[-4px] ${
        inline ? 'relative' : 'absolute'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md"
        style={{
          background: bookmarked ? 'rgb(var(--accent-rgb) / 0.24)' : 'rgba(10,10,12,0.52)',
          borderColor: bookmarked ? 'rgb(var(--accent-rgb) / 0.55)' : 'rgba(255,255,255,0.12)',
        }}
      >
        <Icon
          icon={Bookmark}
          size="sm"
          fill={bookmarked ? 'currentColor' : 'none'}
          strokeWidth={2}
          style={{ color: bookmarked ? 'var(--accent)' : 'rgba(255,255,255,0.82)' }}
        />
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
        className="glass-row animate-rise flex min-h-[68px] items-center gap-0.5 rounded-[20px] py-2 pl-2.5 pr-1"
        style={delay}
      >
        <button
          type="button"
          data-card
          onClick={() => onOpen(source, tab)}
          className="press-sm flex min-h-[52px] min-w-0 flex-1 items-center gap-3 rounded-[16px] text-left outline-offset-2"
        >
          <SourceIcon
            pkg={source.pkg}
            iconUrl={source.iconUrl}
            url={url === '#' ? undefined : url}
            emoji={source.emoji}
            name={name}
            size={SITE_ICON_SIZES.row}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-[#F5F5F7]">
              {name}
            </span>
            <span className="mt-0.5 block truncate text-[10.5px] text-white/40" style={{ fontFamily: mono }}>
              {domain}
              {source.lang ? ` · ${source.lang.toUpperCase()}` : ''}
              {source.version ? ` · v${source.version}` : ''}
              {source.nsfw ? <span className="text-[#FFB86B]"> · 18+</span> : null}
            </span>
            {health && (
              <span className="mt-1.5 flex items-center gap-1.5">
                <HealthInfo status={health} checkedAt={checkedAt} />
              </span>
            )}
          </span>
        </button>
        {health && <HealthRecheck status={health} onRecheck={handleRecheck} />}
        {onBookmark && (
          <BookmarkButton
            name={name}
            bookmarked={bookmarked}
            onBookmark={() => onBookmark(source)}
            inline
          />
        )}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="tv-group animate-rise relative h-full" style={delay}>
      <div className="relative">
        <button
          type="button"
          data-card
          onClick={() => onOpen(source, tab)}
          className="tv-focus press-sm block w-full rounded-[16px] text-left outline-offset-4"
        >
          <CoverField
            name={name}
            url={url === '#' ? undefined : url}
            pkg={source.pkg}
            iconUrl={source.iconUrl}
            emoji={source.emoji}
            aspect="poster"
            iconSize={46}
            className="rounded-[16px]"
          >
            {source.nsfw ? (
              <span
                className="absolute left-2 top-2 rounded-full border border-white/15 bg-black/55 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#FFB86B] backdrop-blur-md"
                style={{ fontFamily: mono }}
              >
                18+
              </span>
            ) : null}
            {source.version ? (
              <span
                className="absolute bottom-2 left-2 rounded-full bg-black/45 px-1.5 py-0.5 text-[9px] text-white/70 backdrop-blur-md"
                style={{ fontFamily: mono }}
              >
                v{source.version}
              </span>
            ) : null}
          </CoverField>
          <span className="mt-2 block px-0.5">
            <span className="line-clamp-2 block text-[12.5px] font-semibold leading-snug tracking-[-0.01em] text-[#F5F5F7]">
              {name}
            </span>
            <span className="mt-0.5 flex items-center gap-1 truncate text-[10.5px] text-white/40" style={{ fontFamily: mono }}>
              <span className="truncate">{domain}</span>
              <span className="shrink-0 text-white/30">
                · {source.lang ? source.lang.toUpperCase() : (tab === 'mysites' ? 'SITE' : 'N/A')}
              </span>
            </span>
          </span>
        </button>
        {onBookmark && (
          <BookmarkButton
            name={name}
            bookmarked={bookmarked}
            onBookmark={() => onBookmark(source)}
            className="right-0 top-0"
          />
        )}
      </div>
      {health && (
        <div className="mt-0.5 px-0.5">
          <HealthBadge status={health} checkedAt={checkedAt} onRecheck={handleRecheck} compact />
        </div>
      )}
    </div>
  )
}

export default memo(SourceCard)
