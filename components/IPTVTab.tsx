'use client'
import { useState, useMemo, useCallback, useRef, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { ChevronDown, ChevronUp, Clock, Search, Star, X } from 'lucide-react'
import { Channel } from '@/lib/types'
import { GUIDE_SOURCE, type Programme } from '@/lib/iptv-guide'
import { useIPTV } from '@/hooks/useIPTV'
import { useIPTVGuide } from '@/hooks/useIPTVGuide'
import { usePullToRefresh } from '@/hooks/usePullToRefresh'
import { scheduleSearchCaretResync } from '@/lib/search-caret'
import Icon from './Icon'
import { ListRowSkeleton } from './Skeleton'
import PullIndicator from './PullIndicator'
import TabGlyph from './TabGlyph'

const IPTVPlayer = dynamic(() => import('./IPTVPlayer'), { ssr: false })
const MiniPlayer = dynamic(() => import('./MiniPlayer'), { ssr: false })

type StreamStatus = 'checking' | 'live' | 'dead'

const mono = 'var(--font-mono), monospace'

interface Props {
  favorites?: string[]
  onToggleFavorite?: (url: string) => void
  /** Persists a new favorites order (favorites-first list + up/down controls). */
  onReorderFavorites?: (favorites: string[]) => void
}

function useStreamCheck() {
  const [streamStatus, setStreamStatus] = useState<Record<string, StreamStatus>>({})
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map())
  const checkedUrlsRef = useRef<Set<string>>(new Set())

  const checkStream = useCallback(async (url: string) => {
    if (checkedUrlsRef.current.has(url)) return

    const controller = new AbortController()
    abortControllersRef.current.set(url, controller)
    checkedUrlsRef.current.add(url)

    setStreamStatus(prev => ({ ...prev, [url]: 'checking' }))
    try {
      // check=1 asks the proxy for a headers-only probe — no body download.
      const res = await fetch(`/api/proxy?check=1&url=${encodeURIComponent(url)}`, {
        signal: controller.signal,
      })
      if (res.ok) {
        setStreamStatus(prev => ({ ...prev, [url]: 'live' }))
        return
      }
      const code = res.headers.get('x-proxy-error-code')
      if (code === 'RATE_LIMITED') {
        // Transient — allow a future retry instead of marking it dead.
        checkedUrlsRef.current.delete(url)
        setStreamStatus(prev => {
          const next = { ...prev }
          delete next[url]
          return next
        })
      } else {
        setStreamStatus(prev => ({ ...prev, [url]: 'dead' }))
      }
    } catch {
      if (!controller.signal.aborted) {
        setStreamStatus(prev => ({ ...prev, [url]: 'dead' }))
      }
    } finally {
      abortControllersRef.current.delete(url)
    }
  }, [])

  useEffect(() => {
    const controllers = abortControllersRef.current
    const checked = checkedUrlsRef.current
    return () => {
      controllers.forEach(controller => controller.abort())
      controllers.clear()
      checked.clear()
    }
  }, [])

  return { streamStatus, checkStream }
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`press-sm flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-full border px-2 text-[12px] font-medium transition-colors ${
        active
          ? 'border-accent/45 bg-accent/15 text-accent'
          : 'border-white/[0.08] bg-white/[0.04] text-white/60 hover:text-white'
      }`}
    >
      {children}
    </button>
  )
}

function ChannelRow({
  channel,
  onPlay,
  streamStatus,
  onVisible,
  index,
  favorite,
  onToggleFavorite,
  reorder,
  programme,
  nextProgramme,
  now,
}: {
  channel: Channel
  onPlay: (ch: Channel) => void
  streamStatus: StreamStatus | undefined
  onVisible: (url: string) => void
  index: number
  favorite: boolean
  onToggleFavorite?: (url: string) => void
  /** Present only in the favorites view: index in the saved list + move handler. */
  reorder?: { index: number; total: number; onMove: (from: number, dir: -1 | 1) => void }
  programme?: Programme
  nextProgramme?: Programme
  now: number
}) {
  const ref = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          onVisible(channel.url)
          observer.disconnect()
        }
      },
      { threshold: 0.1 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [channel.url, onVisible])

  const dotColor = streamStatus === 'live'
    ? '#30D158'
    : streamStatus === 'dead'
      ? '#FF453A'
      : streamStatus === 'checking'
        ? '#FF9F0A'
        : 'rgba(255,255,255,0.25)'

  const dotLabel = streamStatus === 'live' ? 'Stream is live'
    : streamStatus === 'dead' ? 'Stream is unavailable'
      : streamStatus === 'checking' ? 'Checking stream'
        : 'Not checked yet'

  const sub = [channel.group, channel.country, channel.language].filter(Boolean).join(' · ') || channel.source || 'IPTV'
  const percent = programme ? ((now - programme.start) / (programme.end - programme.start)) * 100 : 0
  const minutesLeft = programme ? Math.ceil((programme.end - now) / 60_000) : 0

  return (
    <div
      className="animate-rise relative"
      style={{ animationDuration: '0.2s', animationDelay: `${Math.min((index % 16) * 0.02, 0.24)}s` }}
    >
      <button
        ref={ref}
        type="button"
        data-card
        onClick={() => onPlay(channel)}
        className={`glass-row press-sm flex min-h-[68px] w-full items-center gap-3 rounded-[20px] py-2.5 pl-3 text-left outline-offset-[-2px] ${
          reorder ? 'pr-[8.5rem]' : 'pr-12'
        }`}
      >
        {/* Logo (fallback glyph stays underneath if the logo fails to load) */}
        <span
          aria-hidden="true"
          className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.1] bg-white/[0.06] text-accent"
        >
          <TabGlyph tab="iptv" size={18} />
          {channel.logo ? (
            // Channel logos come from arbitrary third-party playlist hosts, so
            // they cannot be routed through next/image's optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={channel.logo}
              alt=""
              width={44}
              height={44}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full bg-[var(--surface-2)] object-contain p-1"
              onError={(e) => { e.currentTarget.style.display = 'none' }}
            />
          ) : null}
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-[#F5F5F7]">
              {channel.name}
            </span>
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full transition-all duration-300"
              style={{
                background: dotColor,
                boxShadow: streamStatus === 'live' ? '0 0 8px rgba(48,209,88,0.85)' : 'none',
                animation: streamStatus === 'checking' ? 'pulse 1.2s ease-in-out infinite' : undefined,
              }}
            />
          </span>
          <span className="mt-0.5 block truncate text-[10.5px] text-white/40" style={{ fontFamily: mono }}>
            {sub}
          </span>
          {programme ? (
            <span className="mt-1.5 block">
              <span className="flex items-baseline gap-2 text-[12px]">
                <span className="sr-only">On now:</span>
                <span className="min-w-0 flex-1 truncate text-white/85">{programme.title}</span>
                <span className="shrink-0 text-[10px] text-white/55">{minutesLeft} min left</span>
              </span>
              <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
              </span>
              {nextProgramme && <span className="mt-1 block truncate text-[11px] text-white/55">Next: {nextProgramme.title}</span>}
            </span>
          ) : channel.source === GUIDE_SOURCE ? (
            <span className="mt-1 block truncate text-[11px] text-white/55">No programme info</span>
          ) : null}
          <span className="sr-only" aria-live="polite">{dotLabel}</span>
        </span>
      </button>

      {(reorder || onToggleFavorite) && (
        <div className="absolute right-1.5 top-1/2 z-10 flex -translate-y-1/2 items-center">
          {reorder && (
            <>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); reorder.onMove(reorder.index, -1) }}
                disabled={reorder.index <= 0}
                aria-label={`Move ${channel.name} up in favorites`}
                className="press flex h-11 w-11 items-center justify-center rounded-full text-white/60 hover:bg-white/[0.06] hover:text-white disabled:opacity-20"
              >
                <Icon icon={ChevronUp} size="md" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); reorder.onMove(reorder.index, 1) }}
                disabled={reorder.index >= reorder.total - 1}
                aria-label={`Move ${channel.name} down in favorites`}
                className="press flex h-11 w-11 items-center justify-center rounded-full text-white/60 hover:bg-white/[0.06] hover:text-white disabled:opacity-20"
              >
                <Icon icon={ChevronDown} size="md" />
              </button>
            </>
          )}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleFavorite(channel.url) }}
              aria-label={favorite ? `Remove ${channel.name} from favourites` : `Add ${channel.name} to favourites`}
              aria-pressed={favorite}
              className="press flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/[0.06]"
            >
              <Icon
                icon={Star}
                size="md"
                fill={favorite ? 'currentColor' : 'none'}
                strokeWidth={1.8}
                style={{ color: favorite ? 'var(--accent)' : 'rgba(255,255,255,0.58)' }}
              />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default function IPTVTab({ favorites = [], onToggleFavorite, onReorderFavorites }: Props) {
  const { channels, loading, error, refresh } = useIPTV()
  const { scheduleFor, now } = useIPTVGuide()
  const { streamStatus, checkStream } = useStreamCheck()
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('all')
  const [country, setCountry] = useState('all')
  const [favOnly, setFavOnly] = useState(false)
  const [guideOnly, setGuideOnly] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [limit, setLimit] = useState(200)
  const [retrying, setRetrying] = useState(false)

  const pull = usePullToRefresh(refresh, !loading)

  const favSet = useMemo(() => new Set(favorites), [favorites])
  const favIndex = useMemo(() => {
    const map = new Map<string, number>()
    favorites.forEach((url, i) => map.set(url, i))
    return map
  }, [favorites])
  const channelByUrl = useMemo(() => new Map(channels.map((c) => [c.url, c])), [channels])

  const moveFavorite = useCallback(
    (from: number, dir: -1 | 1) => {
      if (!onReorderFavorites) return
      const to = from + dir
      if (from < 0 || to < 0 || from >= favorites.length || to >= favorites.length) return
      const next = favorites.slice()
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      onReorderFavorites(next)
    },
    [favorites, onReorderFavorites],
  )

  const groups = useMemo(
    () => Array.from(new Set(channels.map((c) => c.group).filter((v): v is string => Boolean(v)))).sort(),
    [channels],
  )

  const countries = useMemo(
    () => Array.from(new Set(channels.map((c) => c.country).filter((v): v is string => Boolean(v)))).sort(),
    [channels],
  )

  const query = search.trim().toLowerCase()

  const filtered = useMemo(() => {
    // In the favorites view, follow the saved favorites order (user-reorderable).
    const base: Channel[] = favOnly
      ? favorites
          .map((url) => channelByUrl.get(url))
          .filter((c): c is Channel => Boolean(c))
      : channels
    return base.filter((c) => {
      if (favOnly && !favSet.has(c.url)) return false
      if (guideOnly && !scheduleFor(c).current) return false
      if (group !== 'all' && c.group !== group) return false
      if (country !== 'all' && c.country !== country) return false
      if (query) {
        const inName = c.name.toLowerCase().includes(query)
        const inGroup = (c.group || '').toLowerCase().includes(query)
        if (!inName && !inGroup) return false
      }
      return true
    })
  }, [channels, favorites, channelByUrl, favOnly, guideOnly, scheduleFor, favSet, group, country, query])

  // Reset pagination when the result set changes (never inside useMemo).
  useEffect(() => {
    setLimit(200)
  }, [search, group, country, favOnly, guideOnly, channels])

  // Drop stale filters if the playlist changed underneath them.
  useEffect(() => {
    if (group !== 'all' && !groups.includes(group)) setGroup('all')
  }, [groups, group])
  useEffect(() => {
    if (country !== 'all' && !countries.includes(country)) setCountry('all')
  }, [countries, country])

  const visible = filtered.slice(0, limit)
  const hasActiveFilters = favOnly || guideOnly || group !== 'all' || country !== 'all' || query.length > 0

  const resetFilters = () => {
    setSearch('')
    setGroup('all')
    setCountry('all')
    setFavOnly(false)
    setGuideOnly(false)
  }

  const handlePlay = useCallback((ch: Channel) => {
    setActiveChannel((prev) => (prev?.url === ch.url ? prev : ch))
  }, [])

  const handleRetry = async () => {
    setRetrying(true)
    try {
      await refresh()
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className={`iptv-layout flex min-h-0 flex-1 flex-col${activeChannel && !expanded ? ' iptv-with-preview' : ''}`}>
      {expanded && activeChannel && (
        <IPTVPlayer
          url={activeChannel.url}
          name={activeChannel.name}
          onClose={() => setExpanded(false)}
        />
      )}

      {/* Filter bar */}
      <div className="iptv-filters flex shrink-0 flex-col gap-2.5 border-b border-white/[0.06] px-4 pb-3 pt-1 md:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="search-shell flex h-11 flex-1 items-center gap-2.5 rounded-full px-4">
            <Icon icon={Search} size="sm" className="search-shell-icon text-white/40" />
            <label htmlFor="iptv-search" className="sr-only">Search channels</label>
            <input
              id="iptv-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onFocus={(e) => scheduleSearchCaretResync(e.currentTarget)}
              placeholder="Search channels…"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[#F5F5F7] outline-none"
              style={{ fontSize: 16 }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear channel search"
                className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/45 hover:text-white"
              >
                <Icon icon={X} size="sm" />
              </button>
            )}
          </div>
          <span
            aria-live="polite"
            className="shrink-0 text-[12px] font-medium text-white/40"
            style={{ fontFamily: mono }}
          >
            {filtered.length}
          </span>
        </div>

        {!loading && channels.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Channel filters">
              <Chip active={favOnly} onClick={() => setFavOnly((v) => !v)}>
                <Icon icon={Star} size="xs" fill={favOnly ? 'currentColor' : 'none'} strokeWidth={2} />
                <span className="truncate">Favorites{favorites.length > 0 && ` ${favorites.length}`}</span>
              </Chip>
              <Chip active={guideOnly} onClick={() => setGuideOnly((v) => !v)}>
                <Icon icon={Clock} size="xs" />
                <span className="whitespace-nowrap">On now</span>
              </Chip>
              <button
                type="button"
                aria-expanded={filtersOpen}
                aria-controls="iptv-refine"
                onClick={() => setFiltersOpen((open) => !open)}
                className={`press-sm flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-full border px-2 text-[12px] font-medium ${
                  group !== 'all' || country !== 'all'
                    ? 'border-accent/45 bg-accent/15 text-accent'
                    : 'border-white/[0.08] bg-white/[0.04] text-white/60'
                }`}
              >
                Filters
                <Icon icon={ChevronDown} size="xs" className={`transition-transform ${filtersOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <div id="iptv-refine" className="iptv-refine" hidden={!filtersOpen}>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative min-w-0">
                  <label htmlFor="iptv-category" className="sr-only">Channel category</label>
                  <select
                    id="iptv-category"
                    value={group}
                    onChange={(event) => { setFavOnly(false); setGroup(event.target.value) }}
                    className="min-h-[44px] w-full cursor-pointer appearance-none truncate rounded-full border border-white/[0.12] bg-[var(--surface-2)] pl-3 pr-8 text-[13px] text-white"
                  >
                    <option value="all">All categories</option>
                    {groups.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                  <Icon icon={ChevronDown} size="sm" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/55" />
                </div>
                <div className="relative min-w-0">
                  <label htmlFor="iptv-country" className="sr-only">Channel country</label>
                  <select
                    id="iptv-country"
                    value={country}
                    onChange={(event) => setCountry(event.target.value)}
                    className="min-h-[44px] w-full cursor-pointer appearance-none truncate rounded-full border border-white/[0.12] bg-[var(--surface-2)] pl-3 pr-8 text-[13px] text-white"
                  >
                    <option value="all">All countries</option>
                    {countries.map((code) => <option key={code} value={code}>{code}</option>)}
                  </select>
                  <Icon icon={ChevronDown} size="sm" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/55" />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Floating PiP mini player — keeps playing while the list scrolls */}
      {activeChannel && !expanded && (
        <div className="iptv-preview-pane shrink-0 px-4 pt-3 md:px-8">
          <MiniPlayer
            channel={activeChannel}
            onExpand={() => setExpanded(true)}
            onClose={() => setActiveChannel(null)}
          />
        </div>
      )}

      {/* Channel list */}
      <div
        {...pull.handlers}
        className="iptv-channel-list dock-content min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 md:px-8"
      >
        <PullIndicator pull={pull.pull} refreshing={pull.refreshing} />

        {loading ? (
          <div className="flex flex-col gap-2" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <ListRowSkeleton key={i} />
            ))}
          </div>
        ) : error && channels.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center" role="alert">
            <div className="glass flex h-16 w-16 items-center justify-center rounded-full text-[#FF6961]">
              <TabGlyph tab="iptv" size={22} />
            </div>
            <p className="mt-4 text-[15px] font-semibold text-[#F5F5F7]">Failed to load channels</p>
            <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-white/45">
              The playlists could not be reached. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => void handleRetry()}
              disabled={retrying}
              className="btn-primary press mt-5 px-6 text-[14px] disabled:opacity-50"
            >
              {retrying ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="glass flex h-16 w-16 items-center justify-center rounded-full text-accent/80">
              <Icon icon={Star} size="lg" fill={favOnly ? 'none' : 'currentColor'} />
            </div>
            <p className="mt-4 text-[15px] font-semibold text-[#F5F5F7]">
              {favOnly && favorites.length === 0 ? 'No favorites yet' : guideOnly ? 'No matching programme listings' : 'No channels match'}
            </p>
            <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-white/45">
              {favOnly && favorites.length === 0
                ? 'Tap the star on any channel to keep it one tap away.'
                : guideOnly
                  ? 'Programme listings currently cover supported Pluto TV channels. Try clearing your filters or turning off What’s on now.'
                  : 'Try clearing the filters or searching for something else.'}
            </p>
            {hasActiveFilters && !(favOnly && favorites.length === 0) && (
              <button
                type="button"
                onClick={resetFilters}
                className="btn-glass press mt-5 px-5 text-[13.5px]"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              {visible.map((channel, i) => {
                const { current, next } = scheduleFor(channel)
                return (
                  <ChannelRow
                    key={channel.url}
                    index={i}
                    channel={channel}
                    onPlay={handlePlay}
                    streamStatus={streamStatus[channel.url]}
                    onVisible={checkStream}
                    favorite={favSet.has(channel.url)}
                    onToggleFavorite={onToggleFavorite}
                    programme={current}
                    nextProgramme={next}
                    now={now}
                    reorder={
                      favOnly && onReorderFavorites && favorites.length > 1 && favIndex.has(channel.url)
                        ? {
                            index: favIndex.get(channel.url)!,
                            total: favorites.length,
                            onMove: moveFavorite,
                          }
                        : undefined
                    }
                  />
                )
              })}
            </div>

            {favOnly && favorites.length > 1 && onReorderFavorites && (
              <p className="mt-3 text-center text-[11.5px] text-white/35">
                Use the arrows on a channel to reorder favorites
              </p>
            )}

            {filtered.length > limit && (
              <button
                type="button"
                onClick={() => setLimit((l) => l + 200)}
                className="btn-glass press mt-5 w-full text-[13.5px] text-white/80"
              >
                Load more — {filtered.length - limit} remaining
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
