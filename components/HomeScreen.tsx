'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type UIEvent } from 'react'
import { version } from '@/package.json'
import {
  BookmarkedSource,
  CustomSite,
  RecentSource,
  Source,
  Tab,
  LibraryTab,
  REPO_TABS,
  TAB_META,
} from '@/lib/types'
import { getValidSourceUrl, cleanSourceName } from '@/lib/source-utils'
import { customSiteToSource, visibleCustomSites } from '@/lib/custom-sites'
import { domainOf, timeAgo } from '@/lib/format'
import {
  addRecentSearch,
  loadRecentSearches,
  removeRecentSearch,
  saveRecentSearches,
} from '@/lib/search-history'
import { scheduleSearchCaretResync } from '@/lib/search-caret'
import { usePullToRefresh } from '@/hooks/usePullToRefresh'
import { useOnlineStatus } from '@/hooks/useOnline'
import { useCompactLandscape } from '@/hooks/useCompactLandscape'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Pencil,
  Play,
  Search,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react'
import { SITE_ICON_SIZES } from '@/lib/site-icon'
import Icon from './Icon'
import SourceIcon from './SourceIcon'
import CoverField from './CoverField'
import PullIndicator from './PullIndicator'
import TabGlyph from './TabGlyph'
import { ShelfCardSkeleton } from './Skeleton'
import type { DetailOrigin } from './SourceDetailSheet'

interface Props {
  /** Switches the persistent dock / page to a library destination. */
  onOpenTab: (tab: LibraryTab) => void
  mangaSources: Source[]
  animeSources: Source[]
  altSources: Source[]
  onSelect: (url: string, name: string) => void
  onOpenDetail: (source: Source, origin?: DetailOrigin) => void
  recents?: RecentSource[]
  bookmarks?: BookmarkedSource[]
  customSites?: CustomSite[]
  showNSFW?: boolean
  loading: boolean
  onRefresh: () => Promise<unknown>
  cloudStatus: 'connecting' | 'online' | 'error'
  perryId?: string | null
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  /** Guest mode only: leave the guest session and open the sign-in screen. */
  onSignIn?: () => void
  /** Wipes the Up Next rail (watched/read history, notes and visit counts). */
  onClearRecents?: () => void | Promise<void>
}

type SearchKind = Tab | 'bookmarks' | 'recents' | 'mysites'
type SearchChip = 'all' | SearchKind

interface SearchItem {
  key: string
  source: Source
  tab?: Tab
  kind: SearchKind
}

const SEARCH_LIMIT = 40
const SHELF_SIZE = 12

const mono = 'var(--font-mono), monospace'

const SEARCH_CHIPS: { id: SearchChip; label: string; color?: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'manga', label: 'Manga', color: TAB_META.manga.color },
  { id: 'anime', label: 'Anime', color: TAB_META.anime.color },
  { id: 'alternative', label: 'Alt', color: TAB_META.alternative.color },
  { id: 'mysites', label: 'My Sites', color: TAB_META.mysites.color },
  { id: 'bookmarks', label: 'Bookmarks', color: TAB_META.bookmarks.color },
  { id: 'recents', label: 'Recents' },
]

const KIND_META: Record<SearchKind, { label: string; color: string }> = {
  manga: { label: 'Manga', color: TAB_META.manga.color },
  anime: { label: 'Anime', color: TAB_META.anime.color },
  alternative: { label: 'Alt', color: TAB_META.alternative.color },
  mysites: { label: 'Mine', color: TAB_META.mysites.color },
  bookmarks: { label: 'Saved', color: TAB_META.bookmarks.color },
  recents: { label: 'Recent', color: 'var(--accent)' },
}

function bookmarkToSource(b: BookmarkedSource): Source {
  return {
    name: b.name,
    lang: b.lang,
    nsfw: b.nsfw,
    ...(b.pkg ? { pkg: b.pkg } : {}),
    ...(b.iconUrl ? { iconUrl: b.iconUrl } : {}),
    ...(b.emoji ? { emoji: b.emoji } : {}),
    baseUrl: b.url,
  }
}

function recentToSource(r: RecentSource): Source {
  return {
    name: r.name,
    lang: r.lang,
    nsfw: r.nsfw,
    ...(r.pkg ? { pkg: r.pkg } : {}),
    ...(r.iconUrl ? { iconUrl: r.iconUrl } : {}),
    ...(r.emoji ? { emoji: r.emoji } : {}),
    baseUrl: r.url,
  }
}

function matchesQuery(source: Source, ql: string): boolean {
  const name = cleanSourceName(source.name).toLowerCase()
  if (name.includes(ql)) return true
  const url = (getValidSourceUrl(source) || '').toLowerCase()
  if (url.includes(ql)) return true
  // Subsequence fallback ("mnga" → "mangadex").
  let si = 0
  for (let qi = 0; qi < ql.length; qi++) {
    const idx = name.indexOf(ql[qi], si)
    if (idx === -1) return false
    si = idx + 1
  }
  return true
}

function greetingForHour(): string {
  const h = new Date().getHours()
  if (h < 5) return 'Good night'
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

type ShelfArrows = {
  canLeft: boolean
  canRight: boolean
  onScroll: (direction: 1 | -1) => void
}

function SectionHeader({
  color,
  title,
  count,
  action,
  arrows,
}: {
  color: string
  title: string
  count?: number
  action?: { label: string; onClick: () => void }
  arrows?: ShelfArrows
}) {
  const arrowClass =
    'press-sm flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] text-white/65 transition-colors hover:bg-white/[0.1] hover:text-white disabled:opacity-30'
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: color, boxShadow: `0 0 10px ${color}66` }}
        />
        <h2 className="truncate text-[21px] font-semibold leading-tight tracking-[-0.02em] text-[#F5F5F7] md:text-[24px]">
          {title}
        </h2>
        {typeof count === 'number' && (
          <span className="pt-0.5 text-[12px] font-medium text-white/35" style={{ fontFamily: mono }}>
            {count}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {arrows && (
          <div className="hidden items-center gap-1 md:flex">
            <button
              type="button"
              onClick={() => arrows.onScroll(-1)}
              disabled={!arrows.canLeft}
              aria-label={`Scroll ${title} left`}
              className={arrowClass}
            >
              <Icon icon={ChevronLeft} size="sm" />
            </button>
            <button
              type="button"
              onClick={() => arrows.onScroll(1)}
              disabled={!arrows.canRight}
              aria-label={`Scroll ${title} right`}
              className={arrowClass}
            >
              <Icon icon={ChevronRight} size="sm" />
            </button>
          </div>
        )}
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="press-sm flex min-h-[44px] shrink-0 items-center gap-0.5 rounded-full px-2.5 text-[13px] font-medium text-accent/80 transition-colors hover:text-accent"
          >
            {action.label}
            <Icon icon={ChevronRight} size="sm" />
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Tracks horizontal overflow for a shelf: drives the edge fades on phones,
 * the desktop arrows (Up Next) and reports when neither side has more cards.
 */
function useShelfScroll(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    const left = el.scrollLeft > 4
    const right = max > 4 && el.scrollLeft < max - 4
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(el)
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [enabled, update])

  const scrollByPage = useCallback((direction: 1 | -1) => {
    const el = ref.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({
      left: direction * Math.max(240, el.clientWidth * 0.8),
      behavior: reduce ? 'auto' : 'smooth',
    })
  }, [])

  return { ref, canLeft: edges.left, canRight: edges.right, scrollByPage, update }
}

function ShelfSection({
  color,
  title,
  ariaLabel,
  count,
  action,
  grid = false,
  arrows = false,
  empty,
  children,
}: {
  color: string
  title: string
  ariaLabel?: string
  count?: number
  action?: { label: string; onClick: () => void }
  grid?: boolean
  arrows?: boolean
  empty?: ReactNode
  children?: ReactNode
}) {
  const hasShelf = empty === undefined
  const { ref, canLeft, canRight, scrollByPage, update } = useShelfScroll(hasShelf)

  // Lists arrive after loading or refresh; re-measure once their cards render.
  useEffect(() => {
    if (hasShelf) update()
  }, [children, hasShelf, update])

  return (
    <section className="mt-8" aria-label={ariaLabel ?? title}>
      <SectionHeader
        color={color}
        title={title}
        count={count}
        action={action}
        arrows={arrows ? { canLeft, canRight, onScroll: scrollByPage } : undefined}
      />
      {hasShelf ? (
        <div
          ref={ref}
          className={`shelf no-scrollbar ${grid ? 'home-shelf-grid' : ''} ${
            canLeft ? 'shelf-fade-left' : ''
          } ${canRight ? 'shelf-fade-right' : ''}`}
        >
          {children}
        </div>
      ) : (
        empty
      )}
    </section>
  )
}

function ShelfStatusChip({ online }: { online: boolean }) {
  return (
    <span
      role="status"
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-[11.5px] font-medium"
      style={{ color: online ? 'rgba(245,245,247,0.72)' : '#FF6961' }}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full"
        style={{
          background: online ? 'var(--accent)' : '#FF453A',
          boxShadow: online ? '0 0 8px rgb(var(--accent-rgb) / 0.8)' : 'none',
        }}
      />
      {online ? 'Library online' : 'Library offline'}
    </span>
  )
}

function NsfwBadge() {
  return (
    <span
      className="rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-[#FFB86B] backdrop-blur-md"
      style={{ fontFamily: mono }}
    >
      18+
    </span>
  )
}

/** 2:3 cover poster card used on every Home shelf. */
function PosterCard({
  source,
  index,
  onOpen,
}: {
  source: Source
  index: number
  onOpen: () => void
}) {
  const name = cleanSourceName(source.name)
  const url = getValidSourceUrl(source) || ''
  return (
    <div
      className="tv-group animate-rise w-[132px] shrink-0 md:w-[156px]"
      style={{ animationDuration: '0.28s', animationDelay: `${Math.min(index * 0.03, 0.24)}s` }}
    >
      <button
        type="button"
        data-card
        onClick={onOpen}
        className="tv-focus press-sm block w-full rounded-[18px] text-left outline-offset-4"
      >
        <CoverField
          name={name}
          url={url || undefined}
          pkg={source.pkg}
          iconUrl={source.iconUrl}
          emoji={source.emoji}
          aspect="poster"
          className="rounded-[18px]"
        >
          {source.nsfw ? (
            <span className="absolute left-2 top-2">
              <NsfwBadge />
            </span>
          ) : null}
        </CoverField>
        <span className="mt-2.5 block px-0.5">
          <span className="line-clamp-2 block text-[13px] font-semibold leading-snug tracking-[-0.01em] text-[#F5F5F7]">
            {name}
          </span>
          <span className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-white/40">
            <span className="truncate">{domainOf(url)}</span>
            {source.lang ? <span className="shrink-0 text-white/30">· {source.lang.toUpperCase()}</span> : null}
          </span>
        </span>
      </button>
    </div>
  )
}

/** 16:9 Up Next card: tap for details, play circle to resume in one tap. */
function UpNextCard({
  recent,
  index,
  mounted,
  onSelect,
  onOpenDetail,
}: {
  recent: RecentSource
  index: number
  mounted: boolean
  onSelect: () => void
  onOpenDetail: () => void
}) {
  const name = cleanSourceName(recent.name)
  const when = mounted ? timeAgo(recent.visitedAt) : ''
  const url = recent.url
  return (
    <div
      className="tv-group animate-rise relative w-[260px] shrink-0 sm:w-[300px]"
      style={{ animationDuration: '0.28s', animationDelay: `${Math.min(index * 0.03, 0.24)}s` }}
    >
      <button
        type="button"
        data-card
        onClick={onOpenDetail}
        className="tv-focus press-sm block w-full rounded-[22px] text-left outline-offset-4"
      >
        <CoverField
          name={name}
          url={url}
          pkg={recent.pkg}
          iconUrl={recent.iconUrl}
          emoji={recent.emoji}
          aspect="wide"
          className="rounded-[22px]"
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent"
          />
          <div className="absolute inset-x-0 bottom-0 p-3.5 pr-16">
            <span className="block truncate text-[14px] font-semibold leading-snug tracking-[-0.01em] text-white">
              {name}
            </span>
            <span
              className="mt-1 flex items-center gap-1.5 truncate text-[10.5px] text-white/55"
              style={{ fontFamily: mono }}
            >
              {recent.lang ? `${recent.lang.toUpperCase()} · ` : ''}
              {when || 'Continue'}
              {recent.visits && recent.visits > 1 ? ` · ${recent.visits}×` : ''}
            </span>
            {recent.note ? (
              <span className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent">
                <Icon icon={Pencil} size="xs" />
                <span className="truncate">{recent.note}</span>
              </span>
            ) : null}
          </div>
        </CoverField>
      </button>

      <button
        type="button"
        onClick={onSelect}
        aria-label={`Continue ${name}`}
        className="press absolute bottom-3 right-3 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-accent transition-transform hover:scale-105"
        style={{ color: 'var(--accent-ink)', boxShadow: '0 8px 24px rgb(var(--accent-rgb) / 0.32)' }}
      >
        <Icon icon={Play} size="sm" fill="currentColor" strokeWidth={2} />
      </button>
    </div>
  )
}

function ShelfSkeleton() {
  return (
    <div className="shelf no-scrollbar" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, i) => (
        <ShelfCardSkeleton key={i} />
      ))}
    </div>
  )
}

export default function HomeScreen({
  onOpenTab,
  mangaSources,
  animeSources,
  altSources,
  onSelect,
  onOpenDetail,
  recents = [],
  bookmarks = [],
  customSites = [],
  showNSFW = false,
  loading,
  onRefresh,
  cloudStatus,
  perryId,
  authMode,
  onSignIn,
  onClearRecents,
}: Props) {
  const [query, setQuery] = useState('')
  const [chip, setChip] = useState<SearchChip>('all')
  const [searchLimit, setSearchLimit] = useState(SEARCH_LIMIT)
  const [scrolled, setScrolled] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [recentSearches, setRecentSearches] = useState<string[]>([])
  const [confirmClearRecents, setConfirmClearRecents] = useState(false)
  const [searchFocused, setSearchFocused] = useState(false)
  const clearRecentsTimer = useRef<number | null>(null)
  const searchBlurTimer = useRef<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const online = useOnlineStatus()
  const pull = usePullToRefresh(onRefresh)
  const compactLandscape = useCompactLandscape()

  useEffect(() => {
    setMounted(true)
    setRecentSearches(loadRecentSearches())
  }, [])

  // Keyboard shortcut: press “/” to jump into the search box.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      searchInputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const rememberSearch = useCallback((value: string) => {
    const next = addRecentSearch(loadRecentSearches(), value)
    if (next.length === 0) return
    saveRecentSearches(next)
    setRecentSearches(next)
  }, [])

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault()
    const value = query.trim()
    if (value) rememberSearch(value)
  }

  const handleRemoveRecentSearch = (term: string) => {
    const next = removeRecentSearch(recentSearches, term)
    saveRecentSearches(next)
    setRecentSearches(next)
  }

  const clearRecentSearches = () => {
    saveRecentSearches([])
    setRecentSearches([])
  }

  // Clear the Up Next rail — two taps, so a stray thumb can't wipe your place.
  useEffect(() => {
    return () => {
      if (clearRecentsTimer.current) window.clearTimeout(clearRecentsTimer.current)
      if (searchBlurTimer.current) window.clearTimeout(searchBlurTimer.current)
    }
  }, [])

  // Recent searches only show while Search is focused. The short grace period
  // lets a tap on a chip or its remove button register before the row hides.
  const handleSearchFocus = () => {
    if (searchBlurTimer.current) {
      window.clearTimeout(searchBlurTimer.current)
      searchBlurTimer.current = null
    }
    setSearchFocused(true)
  }

  const handleSearchBlur = () => {
    if (searchBlurTimer.current) window.clearTimeout(searchBlurTimer.current)
    searchBlurTimer.current = window.setTimeout(() => {
      searchBlurTimer.current = null
      setSearchFocused(false)
    }, 140)
  }

  useEffect(() => {
    if (recents.length === 0 && confirmClearRecents) setConfirmClearRecents(false)
  }, [recents.length, confirmClearRecents])

  const handleClearRecents = () => {
    if (!onClearRecents) return
    if (!confirmClearRecents) {
      setConfirmClearRecents(true)
      if (clearRecentsTimer.current) window.clearTimeout(clearRecentsTimer.current)
      clearRecentsTimer.current = window.setTimeout(() => setConfirmClearRecents(false), 3200)
      return
    }
    if (clearRecentsTimer.current) window.clearTimeout(clearRecentsTimer.current)
    setConfirmClearRecents(false)
    void onClearRecents()
  }

  useEffect(() => {
    setSearchLimit(SEARCH_LIMIT)
  }, [query, chip])

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const top = event.currentTarget.scrollTop
    setScrolled((prev) => (top > 56 ? true : top < 12 ? false : prev))
  }, [])

  const reposByTab = useMemo<Record<Tab, Source[]>>(
    () => ({ manga: mangaSources, anime: animeSources, alternative: altSources }),
    [mangaSources, animeSources, altSources],
  )

  const visibleSites = useMemo(() => visibleCustomSites(customSites, showNSFW), [customSites, showNSFW])
  const totalSources = mangaSources.length + animeSources.length + altSources.length
  const libraryOnline = online && cloudStatus !== 'error'

  const greeting = mounted ? greetingForHour() : 'Welcome back'
  const who = perryId ? perryId : authMode === 'guest' ? 'Guest' : null

  // ── Global search index ──────────────────────────────────────────────────
  const { repoItems, siteItems, bookmarkItems, recentItems } = useMemo(() => {
    const repos: SearchItem[] = []
    for (const tab of REPO_TABS) {
      for (const source of reposByTab[tab]) {
        const url = getValidSourceUrl(source) || source.name
        repos.push({ key: `${tab}:${url}`, source, tab, kind: tab })
      }
    }
    const sites: SearchItem[] = visibleSites.map((site) => ({
      key: `my:${site.id}`,
      source: customSiteToSource(site),
      kind: 'mysites',
    }))
    const saved: SearchItem[] = bookmarks.map((b) => ({
      key: `bm:${b.url}`,
      source: bookmarkToSource(b),
      kind: 'bookmarks',
    }))
    const visited: SearchItem[] = recents.map((r) => ({
      key: `rc:${r.url}`,
      source: recentToSource(r),
      kind: 'recents',
    }))
    return { repoItems: repos, siteItems: sites, bookmarkItems: saved, recentItems: visited }
  }, [reposByTab, visibleSites, bookmarks, recents])

  const trimmedQuery = query.trim()
  const searching = trimmedQuery.length > 0

  const resultsByKind = useMemo<Record<SearchChip, SearchItem[]>>(() => {
    const empty: Record<SearchChip, SearchItem[]> = {
      all: [], manga: [], anime: [], alternative: [], mysites: [], bookmarks: [], recents: [],
    }
    const ql = trimmedQuery.toLowerCase()
    if (!ql) return empty

    const filter = (items: SearchItem[]) => items.filter((item) => matchesQuery(item.source, ql))
    const manga = filter(repoItems.filter((item) => item.tab === 'manga'))
    const anime = filter(repoItems.filter((item) => item.tab === 'anime'))
    const alternative = filter(repoItems.filter((item) => item.tab === 'alternative'))
    const mine = filter(siteItems)
    const saved = filter(bookmarkItems)
    const visited = filter(recentItems)

    // "All" is de-duplicated by URL, preferring the repo entry (keeps its tab).
    const all: SearchItem[] = []
    const seen = new Set<string>()
    for (const group of [manga, anime, alternative, mine, saved, visited]) {
      for (const item of group) {
        const dedupeKey = getValidSourceUrl(item.source) || `name:${cleanSourceName(item.source.name)}`
        if (seen.has(dedupeKey)) continue
        seen.add(dedupeKey)
        all.push(item)
      }
    }
    return { all, manga, anime, alternative, mysites: mine, bookmarks: saved, recents: visited }
  }, [trimmedQuery, repoItems, siteItems, bookmarkItems, recentItems])

  const activeResults = resultsByKind[chip]
  const shownResults = activeResults.slice(0, searchLimit)

  const handleQueryChange = (value: string) => {
    setQuery(value)
    if (!value.trim()) setChip('all')
  }

  const clearSearch = () => {
    setQuery('')
    setChip('all')
  }

  const featured = recents[0]
  const featuredName = featured ? cleanSourceName(featured.name) : ''
  const featuredWhen = featured && mounted ? timeAgo(featured.visitedAt) : ''
  // The hero already features recents[0]; don't repeat it in the rail below.
  const upNext = recents.slice(1)

  const quickTiles: { tab: LibraryTab; label: string; sub: string; color: string }[] = [
    {
      tab: 'manga',
      label: 'Manga',
      sub: loading ? 'Loading…' : `${mangaSources.length} sources`,
      color: TAB_META.manga.color,
    },
    {
      tab: 'anime',
      label: 'Anime',
      sub: loading ? 'Loading…' : `${animeSources.length} sources`,
      color: TAB_META.anime.color,
    },
    {
      tab: 'alternative',
      label: 'Novels',
      sub: loading ? 'Loading…' : `${altSources.length} sources`,
      color: TAB_META.alternative.color,
    },
    {
      tab: 'iptv',
      label: 'Live TV',
      sub: 'Guide & channels',
      color: TAB_META.iptv.color,
    },
    {
      tab: 'mysites',
      label: 'My Sites',
      sub: loading ? 'Loading…' : visibleSites.length > 0 ? `${visibleSites.length} saved` : 'Add your own',
      color: TAB_META.mysites.color,
    },
    {
      tab: 'bookmarks',
      label: 'Bookmarks',
      sub: loading ? 'Loading…' : bookmarks.length > 0 ? `${bookmarks.length} saved` : 'Pin favorites',
      color: TAB_META.bookmarks.color,
    },
  ]

  const heading = (
    <header className="section-heading relative overflow-hidden px-4 pb-2 pt-5 md:px-8 md:pt-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute -top-28 right-[-6%] h-72 w-72 rounded-full blur-[100px]"
          style={{ background: 'rgb(var(--accent-rgb) / 0.16)' }}
        />
        <div
          className="absolute right-36 top-4 h-44 w-44 rounded-full blur-[90px]"
          style={{ background: 'rgb(var(--accent-rgb) / 0.08)' }}
        />
      </div>
      <div className="relative mx-auto flex w-full max-w-6xl items-end justify-between gap-3">
        <div className="home-heading-title min-w-0">
          <p className="text-[13px] font-medium text-white/45">
            {greeting}{who ? `, ${who}` : ''}
          </p>
          <h1 className="mt-1 text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#F5F5F7] md:text-[44px]">
            Home
          </h1>
          {authMode === 'guest' && onSignIn ? (
            <button
              type="button"
              onClick={onSignIn}
              className="btn-glass press-sm mt-3 min-h-[40px] gap-1.5 px-3.5 text-[12.5px]"
            >
              <Icon icon={UserRound} size="sm" />
              Sign in or create ID
            </button>
          ) : null}
        </div>
        <div className="pb-1">
          <ShelfStatusChip online={libraryOnline} />
        </div>
      </div>
    </header>
  )

  return (
    <div className="app-shell flex h-full min-h-0 flex-1 flex-col">
      {/* Compact landscape keeps the greeting header above the pinned search so
          the existing scroll-collapse rules can hide it. In portrait/desktop
          the header lives inside the scroller and scrolls away with content. */}
      {compactLandscape ? heading : null}

      {/* Search bar stays outside the scroller: iOS WebKit draws the caret
          outside an input inside a sticky/scrolling ancestor when the
          keyboard opens, so only the content below scrolls. */}
      <div
        className={`search-dock z-30 shrink-0 border-b border-white/[0.07] transition-shadow duration-300 ${
          scrolled ? 'shadow-[0_16px_36px_rgba(0,0,0,0.45)]' : ''
        }`}
      >
        <div className="mx-auto w-full max-w-6xl px-4 py-2.5 md:px-8">
          <form role="search" className="flex items-center gap-2.5" onSubmit={handleSearchSubmit}>
            <div
              className="search-shell flex h-11 flex-1 items-center gap-2.5 rounded-full px-4"
              onFocus={handleSearchFocus}
              onBlur={handleSearchBlur}
            >
              <Icon icon={Search} size="sm" className="search-shell-icon text-white/40" />
              <label htmlFor="global-search" className="sr-only">Search everything</label>
              <input
                ref={searchInputRef}
                id="global-search"
                type="search"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                onFocus={(e) => scheduleSearchCaretResync(e.currentTarget)}
                placeholder="Search sources, My Sites, bookmarks…"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                className="min-w-0 flex-1 bg-transparent text-[15px] text-[#F5F5F7] outline-none"
                style={{ fontSize: 16 }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="press -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/45 hover:text-white"
                >
                  <Icon icon={X} size="sm" />
                </button>
              ) : null}
            </div>
          </form>
        </div>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        data-library-scroller
        {...pull.handlers}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain"
      >
        <PullIndicator pull={pull.pull} refreshing={pull.refreshing} />

        {compactLandscape ? null : heading}

        {/* Offline banner */}
        {!online && (
          <div className="mx-auto w-full max-w-6xl px-4 pt-3 md:px-8">
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-2xl border border-[#FF9F0A]/25 bg-[#FF9F0A]/10 px-3.5 py-2.5 text-[12.5px] text-[#FFC978]"
            >
              <Icon icon={WifiOff} size="sm" />
              <span>You&apos;re offline — showing cached sources, bookmarks and recents.</span>
            </div>
          </div>
        )}

        <div className="home-content dock-content mx-auto w-full max-w-6xl">
        {searching ? (
          /* ── Global search results ─────────────────────────────────────── */
          <div className="pt-4">
            <p className="text-[13px] text-white/45">
              {activeResults.length} result{activeResults.length === 1 ? '' : 's'} for &ldquo;{trimmedQuery}&rdquo;
            </p>

            <div
              className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 md:mx-0 md:px-0"
              role="tablist"
              aria-label="Search filters"
            >
              {SEARCH_CHIPS.map((c) => {
                const active = chip === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setChip(c.id)}
                    className={`press-sm flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-medium transition-colors ${
                      active
                        ? 'border-accent/45 bg-accent/20 text-accent'
                        : 'border-white/[0.08] bg-white/[0.04] text-white/65 hover:text-white'
                    }`}
                  >
                    {c.color ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: active ? 'var(--accent)' : c.color }}
                      />
                    ) : null}
                    {c.label}
                    <span className="text-[11px] opacity-55">{resultsByKind[c.id].length}</span>
                  </button>
                )
              })}
            </div>

            {shownResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="glass flex h-14 w-14 items-center justify-center rounded-full text-white/35">
                  <Icon icon={Search} size="lg" />
                </div>
                <p className="mt-4 text-[15px] font-semibold text-white/80">No matches for &ldquo;{trimmedQuery}&rdquo;</p>
                <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-white/40">
                  Try a different spelling, a domain name, or switch to another result tab.
                </p>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {shownResults.map((item) => {
                  const name = cleanSourceName(item.source.name)
                  const url = getValidSourceUrl(item.source) || ''
                  const kind = KIND_META[item.kind]
                  const origin: DetailOrigin = item.tab ?? item.kind
                  const accentKind = kind.color.startsWith('var')
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-card
                      onClick={() => {
                        rememberSearch(trimmedQuery)
                        onOpenDetail(item.source, origin)
                      }}
                      className="glass-row press-sm flex min-h-[64px] w-full items-center gap-3 rounded-[20px] px-3 py-2.5 text-left outline-offset-[-2px]"
                    >
                      <SourceIcon
                        pkg={item.source.pkg}
                        iconUrl={item.source.iconUrl}
                        url={url || undefined}
                        emoji={item.source.emoji}
                        name={name}
                        size={SITE_ICON_SIZES.row}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold tracking-[-0.01em] text-[#F5F5F7]">
                          {name}
                        </span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-white/45" style={{ fontFamily: mono }}>
                          {domainOf(url)}{item.source.lang ? ` · ${item.source.lang.toUpperCase()}` : ''}
                        </span>
                      </span>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                        style={{
                          color: kind.color,
                          background: accentKind ? 'rgb(var(--accent-rgb) / 0.12)' : `${kind.color}1c`,
                          border: `1px solid ${accentKind ? 'rgb(var(--accent-rgb) / 0.3)' : `${kind.color}3a`}`,
                        }}
                      >
                        {kind.label}
                      </span>
                    </button>
                  )
                })}
                {activeResults.length > searchLimit && (
                  <button
                    type="button"
                    onClick={() => setSearchLimit((n) => n + SEARCH_LIMIT)}
                    className="btn-glass press mt-2 min-h-[48px] w-full text-[13px]"
                  >
                    Show more — {activeResults.length - searchLimit} remaining
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ── Living Room shelves ───────────────────────────────────────── */
          <>
            {/* Recent searches — revealed only while Search is focused */}
            {recentSearches.length > 0 && searchFocused && (
              <div
                className="animate-rise mt-4 flex items-center gap-2 overflow-x-auto overscroll-x-contain no-scrollbar"
                aria-label="Recent searches"
              >
                <span className="shrink-0 pl-1 text-[12px] font-medium text-white/40">Recent</span>
                {recentSearches.map((term) => (
                  <span
                    key={term}
                    className="relative inline-flex shrink-0 items-center rounded-full border border-white/[0.08] bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleQueryChange(term)}
                      className="press-sm flex min-h-[44px] items-center rounded-full pl-3.5 pr-11 text-[13px] text-white/75"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleRemoveRecentSearch(term)}
                      aria-label={`Remove “${term}” from recent searches`}
                      className="press absolute right-0 flex h-11 w-11 items-center justify-center rounded-full text-white/35 hover:text-white/70"
                    >
                      <Icon icon={X} size="xs" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={clearRecentSearches}
                  className="press-sm flex min-h-[44px] shrink-0 items-center rounded-full px-2 text-[12px] font-medium text-white/40 hover:text-white/75"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Hero — featured Continue card, or quick-launch tiles for a fresh shelf */}
            {featured ? (
              <div className="home-hero tv-group animate-rise relative mt-4 overflow-hidden rounded-[28px] shadow-tv">
                <button
                  type="button"
                  data-card
                  onClick={() => onOpenDetail(recentToSource(featured), 'recents')}
                  className="tv-focus press-sm block w-full rounded-[28px] text-left outline-offset-4"
                >
                  <CoverField
                    name={featuredName}
                    url={featured.url}
                    pkg={featured.pkg}
                    iconUrl={featured.iconUrl}
                    emoji={featured.emoji}
                    aspect="hero"
                    className="rounded-[28px]"
                  >
                    <div
                      aria-hidden="true"
                      className="home-hero-shade absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent md:bg-gradient-to-r md:from-black/85 md:via-black/35 md:to-transparent"
                    />
                    <div className="home-hero-content absolute inset-x-0 bottom-0 p-5 pr-[140px] md:inset-y-0 md:right-auto md:flex md:max-w-[62%] md:flex-col md:justify-end md:p-8 md:pr-0">
                      <span className="home-hero-eyebrow flex items-center gap-2 text-[12px] font-semibold text-accent">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-accent"
                          style={{ boxShadow: '0 0 8px rgb(var(--accent-rgb) / 0.8)' }}
                        />
                        Continue
                      </span>
                      <span className="home-hero-title mt-1.5 line-clamp-2 text-[26px] font-semibold leading-[1.08] tracking-[-0.03em] text-white md:text-[36px]">
                        {featuredName}
                      </span>
                      <span
                        className="home-hero-meta mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/55"
                        style={{ fontFamily: mono }}
                      >
                        {featured.nsfw ? <span className="text-[#FFB86B]">18+</span> : null}
                        <span>{domainOf(featured.url)}</span>
                        {featured.lang ? <span>· {featured.lang.toUpperCase()}</span> : null}
                        {featuredWhen ? <span>· {featuredWhen}</span> : null}
                        {featured.visits && featured.visits > 1 ? <span>· {featured.visits}×</span> : null}
                      </span>
                      {featured.note ? (
                        <span className="home-hero-note mt-2 inline-flex w-fit max-w-full items-center gap-1.5 rounded-full bg-white/[0.12] px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur-md">
                          <Icon icon={Pencil} size="xs" />
                          <span className="truncate">{featured.note}</span>
                        </span>
                      ) : null}
                    </div>
                  </CoverField>
                </button>
                <button
                  type="button"
                  onClick={() => onSelect(featured.url, featuredName)}
                  aria-label={`Continue ${featuredName}`}
                  className="home-hero-continue press absolute bottom-5 right-5 z-30 flex min-h-[48px] items-center gap-2 rounded-full bg-accent pl-4 pr-5 text-[13.5px] font-semibold transition-transform hover:scale-[1.03] md:bottom-8 md:right-8"
                  style={{ color: 'var(--accent-ink)', boxShadow: '0 10px 30px rgb(var(--accent-rgb) / 0.32)' }}
                >
                  <Icon icon={Play} size="sm" fill="currentColor" strokeWidth={2} />
                  Continue
                </button>
              </div>
            ) : (
              <div className="home-quick animate-rise mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3">
                {quickTiles.map((tile) => (
                  <button
                    key={tile.tab}
                    type="button"
                    onClick={() => onOpenTab(tile.tab)}
                    className="home-quick-tile press glass-panel flex min-h-[64px] items-center gap-2.5 rounded-[20px] p-3 text-left outline-offset-4 md:min-h-[78px] md:gap-3 md:rounded-[22px] md:p-4"
                  >
                    <span
                      className="home-quick-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl md:h-[42px] md:w-[42px] md:rounded-[14px]"
                      style={{ color: tile.color, background: `${tile.color}2e` }}
                    >
                      <TabGlyph tab={tile.tab} size={19} />
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="home-quick-label block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#F5F5F7] md:text-[14.5px]">
                        {tile.label}
                      </span>
                      <span className="home-quick-sub block truncate text-[11px] text-white/40 md:text-[11.5px]">
                        {tile.sub}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Up Next rail — the hero item stays out so nothing repeats */}
            {upNext.length > 0 && (
              <ShelfSection
                color="var(--accent)"
                title="Up Next"
                count={upNext.length}
                arrows
                action={onClearRecents ? {
                  label: confirmClearRecents ? 'Tap again to clear' : 'Clear history',
                  onClick: handleClearRecents,
                } : undefined}
              >
                {upNext.map((recent, i) => (
                  <UpNextCard
                    key={recent.url}
                    recent={recent}
                    index={i}
                    mounted={mounted}
                    onSelect={() => onSelect(recent.url, cleanSourceName(recent.name))}
                    onOpenDetail={() => onOpenDetail(recentToSource(recent), 'recents')}
                  />
                ))}
              </ShelfSection>
            )}

            {/* My Sites shelf — user-added websites (hidden until at least one is saved) */}
            {visibleSites.length > 0 && (
              <ShelfSection
                color={TAB_META.mysites.color}
                title="My Sites"
                count={visibleSites.length}
                grid
                action={{ label: 'See all', onClick: () => onOpenTab('mysites') }}
              >
                {visibleSites.map((site, i) => {
                  const siteSource = customSiteToSource(site)
                  return (
                    <PosterCard
                      key={site.id}
                      source={siteSource}
                      index={i}
                      onOpen={() => onOpenDetail(siteSource, 'mysites')}
                    />
                  )
                })}
              </ShelfSection>
            )}

            {/* Bookmarks shelf */}
            <ShelfSection
              color={TAB_META.bookmarks.color}
              title="Bookmarks"
              count={bookmarks.length}
              grid
              action={bookmarks.length > 0 ? { label: 'See all', onClick: () => onOpenTab('bookmarks') } : undefined}
              empty={
                bookmarks.length > 0 ? undefined : loading ? (
                  <ShelfSkeleton />
                ) : (
                  <div className="glass-row flex items-center gap-3 rounded-[20px] px-4 py-3.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-white"
                      style={{ background: TAB_META.bookmarks.color }}
                    >
                      <Icon icon={Bookmark} size="md" />
                    </span>
                    <p className="text-[13px] leading-snug text-white/55">
                      No bookmarks yet — open any source and tap <span className="font-semibold text-white/85">Save</span> to pin it here.
                    </p>
                  </div>
                )
              }
            >
              {bookmarks.map((b, i) => (
                <PosterCard
                  key={`${b.url}:${i}`}
                  source={bookmarkToSource(b)}
                  index={i}
                  onOpen={() => onOpenDetail(bookmarkToSource(b), 'bookmarks')}
                />
              ))}
            </ShelfSection>

            {/* Source shelves */}
            {!loading && totalSources === 0 ? (
              <div className="glass-panel mt-8 flex items-center gap-4 rounded-[24px] p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[#FF453A]/15 text-[#FF6961]">
                  <Icon icon={CircleAlert} size="lg" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-white/90">Sources didn&apos;t load</p>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-white/45">
                    Check your connection and pull down to refresh, or retry.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRefresh()}
                  className="btn-primary press min-h-[44px] shrink-0 px-5 text-[13px]"
                >
                  Retry
                </button>
              </div>
            ) : (
              REPO_TABS.map((tab) => {
                const list = reposByTab[tab]
                const meta = TAB_META[tab]
                if (!loading && list.length === 0) return null
                return (
                  <ShelfSection
                    key={tab}
                    color={meta.color}
                    title={meta.label}
                    ariaLabel={`${meta.label} sources`}
                    count={list.length}
                    grid
                    action={{ label: 'See all', onClick: () => onOpenTab(tab) }}
                    empty={loading && list.length === 0 ? <ShelfSkeleton /> : undefined}
                  >
                    {list.slice(0, SHELF_SIZE).map((source, i) => (
                      <PosterCard
                        key={`${getValidSourceUrl(source) || source.name}:${i}`}
                        source={source}
                        index={i}
                        onOpen={() => onOpenDetail(source, tab)}
                      />
                    ))}
                  </ShelfSection>
                )
              })
            )}

            {/* Footer */}
            <footer className="mt-10 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-white/[0.07] pt-5">
              <p className="text-[12px] text-white/45">Perry Hub · By Kuro</p>
              <p className="flex items-center gap-2 text-[11.5px] text-white/45">
                <span>{loading ? 'Loading sources…' : `${totalSources} sources`}</span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span
                  className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-white/50"
                  style={{ fontFamily: mono }}
                >
                  v{version}
                </span>
              </p>
            </footer>
          </>
        )}
        </div>
      </div>
    </div>
  )
}
