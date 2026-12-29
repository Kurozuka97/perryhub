'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type UIEvent } from 'react'
import {
  BookmarkedSource,
  CustomSite,
  RecentSource,
  Source,
  Tab,
  VaultTab,
  QUICK_ACCESS_TABS,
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
import { usePullToRefresh } from '@/hooks/usePullToRefresh'
import { useOnlineStatus } from '@/hooks/useOnline'
import SourceIcon from './SourceIcon'
import TabGlyph from './TabGlyph'
import PullIndicator from './PullIndicator'
import type { DetailOrigin } from './SourceDetailSheet'

interface Props {
  onOpenVault: () => void
  onOpenVaultTab: (tab: VaultTab) => void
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
  /** Wipes the Continue shelf (watched/read history, notes and visit counts). */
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
const display = 'var(--font-display), sans-serif'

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

function PlayIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 4.5v15l12-7.5-12-7.5Z" />
    </svg>
  )
}

function SectionHeader({
  color,
  title,
  count,
  action,
}: {
  color: string
  title: string
  count?: number
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
        <h2 className="truncate text-[20px] leading-none tracking-[0.1em] text-white/95" style={{ fontFamily: display }}>
          {title}
        </h2>
        {typeof count === 'number' && (
          <span className="text-[10px] text-white/35" style={{ fontFamily: mono }}>{count}</span>
        )}
      </div>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="press-sm flex min-h-[44px] shrink-0 items-center gap-0.5 rounded-full px-2.5 text-[12px] font-medium text-accent"
        >
          {action.label}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      )}
    </div>
  )
}

function VaultStatusChip({ online }: { online: boolean }) {
  return (
    <span
      role="status"
      className="flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[9.5px] uppercase tracking-[0.12em]"
      style={{
        fontFamily: mono,
        borderColor: online ? 'rgb(var(--accent-rgb) / 0.3)' : 'rgba(248,113,113,0.3)',
        background: online ? 'rgb(var(--accent-rgb) / 0.1)' : 'rgba(248,113,113,0.1)',
        color: online ? 'var(--accent)' : '#f87171',
      }}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full"
        style={{
          background: 'currentColor',
          boxShadow: online ? '0 0 6px rgb(var(--accent-rgb) / 0.8)' : 'none',
        }}
      />
      {online ? 'Vault online' : 'Vault offline'}
    </span>
  )
}

function ShelfCard({
  source,
  tab,
  tone,
  index,
  onOpen,
}: {
  source: Source
  tab?: Tab
  /** Accent colour override when there is no tab (e.g. My Sites). */
  tone?: string
  index: number
  onOpen: () => void
}) {
  const name = cleanSourceName(source.name)
  const url = getValidSourceUrl(source) || ''
  const color = tab ? TAB_META[tab].color : tone
  return (
    <button
      type="button"
      onClick={onOpen}
      className="press card animate-rise flex h-[146px] w-[150px] flex-col rounded-2xl p-3 text-left outline-offset-[-2px]"
      style={{ animationDuration: '0.24s', animationDelay: `${Math.min(index * 0.03, 0.24)}s` }}
    >
      <div className="flex items-start justify-between gap-2">
        <SourceIcon
          pkg={source.pkg}
          iconUrl={source.iconUrl}
          url={url || undefined}
          emoji={source.emoji}
          name={name}
          size={42}
          radius={12}
          tint={color ? `${color}1f` : undefined}
          fg={color}
        />
        {source.nsfw ? (
          <span
            className="rounded-md border border-[#ff8c42]/30 bg-[#ff8c42]/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-[#ff8c42]"
            style={{ fontFamily: mono }}
          >
            18+
          </span>
        ) : null}
      </div>
      <span className="mt-2.5 line-clamp-2 text-[12.5px] font-semibold leading-snug text-white/90">{name}</span>
      <span className="mt-auto flex items-center gap-1.5 pt-1.5 text-[10px] text-white/40" style={{ fontFamily: mono }}>
        <span className="truncate">{domainOf(url)}</span>
        {source.lang ? <span className="shrink-0 text-white/30">· {source.lang.toUpperCase()}</span> : null}
      </span>
    </button>
  )
}

function RecentCard({
  recent,
  index,
  mounted,
  onSelect,
  onOpenDetail,
}: {
  recent: RecentSource
  index: number
  mounted: boolean
  /** Quick-resume: opens the source straight away. */
  onSelect: () => void
  /** Opens the detail sheet (health status, progress note editor). */
  onOpenDetail: () => void
}) {
  const name = cleanSourceName(recent.name)
  const when = mounted ? timeAgo(recent.visitedAt) : ''
  return (
    <div
      className="animate-rise relative w-[156px] shrink-0"
      style={{ animationDuration: '0.24s', animationDelay: `${Math.min(index * 0.03, 0.24)}s` }}
    >
      {/* Tapping the card opens details (progress note, health, open options)… */}
      <button
        type="button"
        onClick={onOpenDetail}
        className="press card flex h-full w-full flex-col rounded-2xl p-3 text-left outline-offset-[-2px]"
      >
        <div className="flex items-center">
          <SourceIcon
            pkg={recent.pkg}
            iconUrl={recent.iconUrl}
            url={recent.url}
            emoji={recent.emoji}
            name={name}
            size={46}
            radius={13}
          />
        </div>
        <span className="mt-3 block truncate text-[13px] font-semibold text-white/90">{name}</span>
        <span className="mt-0.5 block truncate text-[9.5px] uppercase tracking-[0.1em] text-white/40" style={{ fontFamily: mono }}>
          {recent.lang ? `${recent.lang.toUpperCase()} · ` : ''}{when || 'Continue'}
          {recent.visits && recent.visits > 1 ? ` · ${recent.visits}×` : ''}
        </span>
        {recent.note ? (
          <span
            className="mt-1.5 flex items-center gap-1 rounded-lg bg-accent/[0.12] px-1.5 py-1 text-[10.5px] font-semibold text-accent"
            title={recent.note}
          >
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
            <span className="truncate">{recent.note}</span>
          </span>
        ) : null}
      </button>

      {/* …while the play button resumes in one tap. */}
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Continue ${name}`}
        className="press absolute right-1.5 top-1.5 z-10 flex h-11 w-11 items-center justify-center rounded-full"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
        >
          <PlayIcon size={13} />
        </span>
      </button>
    </div>
  )
}

function ShelfSkeleton() {
  return (
    <div className="shelf no-scrollbar" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="h-[146px] w-[150px] shrink-0 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.03]"
        />
      ))}
    </div>
  )
}

export default function HomeScreen({
  onOpenVault,
  onOpenVaultTab,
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
  const clearRecentsTimer = useRef<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const online = useOnlineStatus()
  const pull = usePullToRefresh(onRefresh)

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

  // Clear the Continue shelf — two taps, so a stray thumb can't wipe your place.
  useEffect(() => {
    return () => {
      if (clearRecentsTimer.current) window.clearTimeout(clearRecentsTimer.current)
    }
  }, [])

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
  const vaultOnline = online && cloudStatus !== 'error'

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

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      {...pull.handlers}
      className="app-shell h-full min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <PullIndicator pull={pull.pull} refreshing={pull.refreshing} />

      {/* Offline banner */}
      {!online && (
        <div className="mx-auto w-full max-w-6xl px-4 pt-3 md:px-8">
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-[#fb923c]/25 bg-[#fb923c]/10 px-3.5 py-2.5 text-[12px] text-[#fdba74]"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 2l20 20" />
              <path d="M8.5 16.5a5 5 0 0 1 7 0" />
              <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
              <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
              <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" />
              <circle cx="12" cy="20" r="1" fill="currentColor" />
            </svg>
            <span>You&apos;re offline — showing cached sources, bookmarks and recents.</span>
          </div>
        </div>
      )}

      {/* Large title hero (collapses into the sticky bar on scroll) */}
      <header className="relative overflow-hidden px-4 pb-4 pt-5 md:px-8 md:pt-7">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div
            className="absolute -top-24 right-[-8%] h-64 w-64 rounded-full blur-[90px]"
            style={{ background: 'rgb(var(--accent-rgb) / 0.24)' }}
          />
          <div className="absolute right-28 top-8 h-40 w-40 rounded-full bg-[#ff8c42]/[0.12] blur-[80px]" />
        </div>
        <div className="relative mx-auto flex w-full max-w-6xl items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.24em] text-white/45" style={{ fontFamily: mono }}>
              {greeting}{who ? `, ${who}` : ''}
            </p>
            <h1
              className="mt-2 text-[46px] leading-[0.9] tracking-[0.05em] text-white md:text-[62px]"
              style={{ fontFamily: display }}
            >
              PERRY{' '}
              <span style={{ WebkitTextStroke: '1.5px rgb(var(--accent-rgb) / 0.75)', color: 'transparent' }}>
                HUB
              </span>
            </h1>
            <p className="mt-3 max-w-md text-[12.5px] leading-relaxed text-white/45">
              Anime, manga, novels and live TV — one clean shelf.
            </p>
            {authMode === 'guest' && onSignIn ? (
              <button
                type="button"
                onClick={onSignIn}
                className="press mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 text-[12px] font-semibold text-accent"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                </svg>
                Sign in or create ID
              </button>
            ) : null}
          </div>
          <div className="pt-0.5">
            <VaultStatusChip online={vaultOnline} />
          </div>
        </div>
      </header>

      {/* Sticky search bar + collapsible compact title */}
      <div className="glass sticky top-0 z-30 border-b border-white/[0.06]">
        <div className="mx-auto w-full max-w-6xl px-4 py-2.5 md:px-8">
          <div
            aria-hidden={!scrolled}
            className={`overflow-hidden transition-all duration-300 ${
              scrolled ? 'mb-2 max-h-9 opacity-100' : 'max-h-0 opacity-0'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[19px] leading-none tracking-[0.2em] text-white" style={{ fontFamily: display }}>
                PERRY <span className="text-accent">HUB</span>
              </span>
              <span className="text-[9.5px] uppercase tracking-[0.16em] text-white/35" style={{ fontFamily: mono }}>
                Shelf
              </span>
            </div>
          </div>

          <form role="search" className="flex items-center gap-2.5" onSubmit={handleSearchSubmit}>
            <div className="flex h-11 flex-1 items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.05] px-3.5 transition-colors focus-within:border-accent/50">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="shrink-0 text-white/40">
                <circle cx="11" cy="11" r="7.5" />
                <path d="m21 21-4.35-4.35" />
              </svg>
              <label htmlFor="global-search" className="sr-only">Search everything</label>
              <input
                ref={searchInputRef}
                id="global-search"
                type="search"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder="Search sources, My Sites, bookmarks…"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                className="min-w-0 flex-1 bg-transparent text-white/90 outline-none placeholder:text-white/35"
                style={{ fontSize: 16 }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="press -mr-2 flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-white/45 hover:text-white"
                >
                  <svg width="13" height="13" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              ) : null}
            </div>
          </form>
        </div>
      </div>

      <div className="home-content mx-auto w-full max-w-6xl px-4 md:px-8">
        {searching ? (
          /* ── Global search results ─────────────────────────────────────── */
          <div className="pt-4">
            <p className="text-[10px] uppercase tracking-[0.18em] text-white/40" style={{ fontFamily: mono }}>
              {activeResults.length} result{activeResults.length === 1 ? '' : 's'} for &ldquo;{trimmedQuery}&rdquo;
            </p>

            <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="tablist" aria-label="Search filters">
              {SEARCH_CHIPS.map((c) => {
                const active = chip === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setChip(c.id)}
                    className={`press-sm flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 text-[11px] uppercase tracking-[0.08em] ${
                      active
                        ? 'border-transparent bg-accent font-semibold text-accent-ink'
                        : 'border-white/[0.08] bg-white/[0.04] text-white/65'
                    }`}
                    style={{ fontFamily: mono }}
                  >
                    {c.color ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: active ? 'var(--accent-ink)' : c.color, opacity: active ? 0.7 : 1 }}
                      />
                    ) : null}
                    {c.label}
                    <span className="opacity-60">{resultsByKind[c.id].length}</span>
                  </button>
                )
              })}
            </div>

            {shownResults.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/[0.07] bg-white/[0.03] text-white/30">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7.5" />
                    <path d="m21 21-4.35-4.35" />
                  </svg>
                </div>
                <p className="mt-4 text-sm font-medium text-white/75">No matches for &ldquo;{trimmedQuery}&rdquo;</p>
                <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-white/40">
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
                  const tone = item.tab ? TAB_META[item.tab].color : item.kind === 'mysites' ? TAB_META.mysites.color : undefined
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        rememberSearch(trimmedQuery)
                        onOpenDetail(item.source, origin)
                      }}
                      className="press-sm card flex min-h-[64px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left outline-offset-[-2px]"
                    >
                      <SourceIcon
                        pkg={item.source.pkg}
                        iconUrl={item.source.iconUrl}
                        url={url || undefined}
                        emoji={item.source.emoji}
                        name={name}
                        size={42}
                        radius={12}
                        tint={tone ? `${tone}1f` : undefined}
                        fg={tone}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-white/90">{name}</span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-white/45" style={{ fontFamily: mono }}>
                          {domainOf(url)}{item.source.lang ? ` · ${item.source.lang.toUpperCase()}` : ''}
                        </span>
                      </span>
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em]"
                        style={{ fontFamily: mono, color: kind.color, background: `${kind.color.startsWith('var') ? 'rgb(var(--accent-rgb) / 0.12)' : `${kind.color}1c`}`, border: `1px solid ${kind.color.startsWith('var') ? 'rgb(var(--accent-rgb) / 0.3)' : `${kind.color}3a`}` }}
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
                    className="press mt-2 min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] text-[11px] uppercase tracking-[0.12em] text-accent"
                    style={{ fontFamily: mono }}
                  >
                    Show more — {activeResults.length - searchLimit} remaining
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ── Streaming shelf dashboard ─────────────────────────────────── */
          <>
            {/* Recent searches */}
            {recentSearches.length > 0 && (
              <div className="mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar" aria-label="Recent searches">
                <span className="shrink-0 text-[9.5px] uppercase tracking-[0.16em] text-white/35" style={{ fontFamily: mono }}>
                  Recent
                </span>
                {recentSearches.map((term) => (
                  <span
                    key={term}
                    className="relative inline-flex shrink-0 items-center rounded-full border border-white/[0.08] bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      onClick={() => handleQueryChange(term)}
                      className="press-sm flex min-h-[44px] items-center rounded-full pl-3.5 pr-10 text-[12px] text-white/75"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecentSearch(term)}
                      aria-label={`Remove “${term}” from recent searches`}
                      className="press absolute right-0 flex h-11 w-10 items-center justify-center rounded-full text-white/35 hover:text-white/70"
                    >
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="press-sm flex min-h-[44px] shrink-0 items-center rounded-full px-2 text-[10px] uppercase tracking-[0.1em] text-white/35 hover:text-white/70"
                  style={{ fontFamily: mono }}
                >
                  Clear
                </button>
              </div>
            )}

            {/* Featured banner */}
            {featured ? (
              <button
                type="button"
                onClick={() => onSelect(featured.url, featuredName)}
                className="press card relative mt-4 w-full overflow-hidden rounded-[24px] p-5 text-left outline-offset-[-3px]"
              >
                <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                  <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full blur-[70px]" style={{ background: 'rgb(var(--accent-rgb) / 0.3)' }} />
                  <div className="absolute bottom-[-70px] left-[-30px] h-44 w-44 rounded-full bg-[#ff8c42]/20 blur-[70px]" />
                </div>
                <div className="relative flex items-center gap-4">
                  <SourceIcon
                    pkg={featured.pkg}
                    iconUrl={featured.iconUrl}
                    url={featured.url}
                    emoji={featured.emoji}
                    name={featuredName}
                    size={64}
                    radius={18}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[9.5px] uppercase tracking-[0.2em] text-accent" style={{ fontFamily: mono }}>
                      Jump back in
                    </p>
                    <h2 className="mt-1 truncate text-[22px] font-semibold leading-tight text-white">{featuredName}</h2>
                    <p className="mt-1 truncate text-[10.5px] uppercase tracking-[0.1em] text-white/45" style={{ fontFamily: mono }}>
                      {domainOf(featured.url)}
                      {featured.lang ? ` · ${featured.lang.toUpperCase()}` : ''}
                      {featuredWhen ? ` · ${featuredWhen}` : ''}
                    </p>
                  </div>
                </div>
                <div className="relative mt-4 flex items-center justify-between gap-3">
                  <span className="truncate text-[10px] uppercase tracking-[0.12em] text-white/40" style={{ fontFamily: mono }}>
                    {featured.nsfw ? '18+ · ' : ''}
                    {featured.note ? `Resume · ${featured.note}` : 'Tap to continue'}
                  </span>
                  <span className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-[12px] font-semibold text-accent-ink">
                    <PlayIcon size={12} /> Continue
                  </span>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenVault}
                className="press card relative mt-4 w-full overflow-hidden rounded-[24px] p-5 text-left outline-offset-[-3px]"
              >
                <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                  <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full blur-[70px]" style={{ background: 'rgb(var(--accent-rgb) / 0.26)' }} />
                  <div className="absolute bottom-[-70px] left-[-30px] h-44 w-44 rounded-full bg-[#a78bfa]/20 blur-[70px]" />
                </div>
                <div className="relative">
                  <p className="text-[9.5px] uppercase tracking-[0.2em] text-accent" style={{ fontFamily: mono }}>
                    Your streaming shelf
                  </p>
                  <h2 className="mt-1 text-[24px] font-semibold leading-tight text-white">Everything in one place</h2>
                  <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-white/50">
                    {loading
                      ? 'Loading your sources…'
                      : totalSources > 100
                        ? `${totalSources} sources across manga, anime and novels — plus live TV.`
                        : 'Browse manga, anime, novels and live TV from one clean shelf.'}
                  </p>
                  <span className="mt-4 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-accent px-4 text-[12px] font-semibold text-accent-ink">
                    Open the Vault
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </span>
                </div>
              </button>
            )}

            {/* Continue shelf */}
            {recents.length > 0 && (
              <section className="mt-7" aria-label="Continue">
                <SectionHeader
                  color="var(--accent)"
                  title="Continue"
                  count={recents.length}
                  action={onClearRecents ? {
                    label: confirmClearRecents ? 'Tap again to clear' : 'Clear history',
                    onClick: handleClearRecents,
                  } : undefined}
                />
                <div className="shelf no-scrollbar">
                  {recents.map((recent, i) => (
                    <RecentCard
                      key={recent.url}
                      recent={recent}
                      index={i}
                      mounted={mounted}
                      onSelect={() => onSelect(recent.url, cleanSourceName(recent.name))}
                      onOpenDetail={() => onOpenDetail(recentToSource(recent), 'recents')}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Bookmarks shelf */}
            <section className="mt-7" aria-label="Bookmarks">
              <SectionHeader
                color={TAB_META.bookmarks.color}
                title="Bookmarks"
                count={bookmarks.length}
                action={bookmarks.length > 0 ? { label: 'See all', onClick: () => onOpenVaultTab('bookmarks') } : undefined}
              />
              {bookmarks.length > 0 ? (
                <div className="shelf no-scrollbar">
                  {bookmarks.map((b, i) => (
                    <ShelfCard
                      key={`${b.url}:${i}`}
                      source={bookmarkToSource(b)}
                      index={i}
                      onOpen={() => onOpenDetail(bookmarkToSource(b), 'bookmarks')}
                    />
                  ))}
                </div>
              ) : loading ? (
                <ShelfSkeleton />
              ) : (
                <div className="card flex items-center gap-3 rounded-2xl px-4 py-3.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ffb020]/15 text-[#ffb020]">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                    </svg>
                  </span>
                  <p className="text-[12.5px] leading-snug text-white/50">
                    No bookmarks yet — open any source and tap <span className="font-medium text-white/75">Save</span> to pin it here.
                  </p>
                </div>
              )}
            </section>

            {/* My Sites shelf — user-added websites (hidden until at least one is saved) */}
            {visibleSites.length > 0 && (
              <section className="mt-7" aria-label="My Sites">
                <SectionHeader
                  color={TAB_META.mysites.color}
                  title="My Sites"
                  count={visibleSites.length}
                  action={{ label: 'See all', onClick: () => onOpenVaultTab('mysites') }}
                />
                <div className="shelf no-scrollbar">
                  {visibleSites.map((site, i) => {
                    const siteSource = customSiteToSource(site)
                    return (
                      <ShelfCard
                        key={site.id}
                        source={siteSource}
                        tone={TAB_META.mysites.color}
                        index={i}
                        onOpen={() => onOpenDetail(siteSource, 'mysites')}
                      />
                    )
                  })}
                </div>
              </section>
            )}

            {/* Quick tiles */}
            <section className="mt-7" aria-label="Quick access">
              <SectionHeader color="var(--accent)" title="Explore" />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {QUICK_ACCESS_TABS.map((tab, i) => {
                  const meta = TAB_META[tab]
                  const isIptv = tab === 'iptv'
                  const count = tab === 'manga' ? mangaSources.length : tab === 'anime' ? animeSources.length : altSources.length
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => onOpenVaultTab(tab)}
                      aria-label={`Open ${meta.label}`}
                      className="press card animate-rise relative min-h-[104px] overflow-hidden rounded-2xl p-4 text-left outline-offset-[-2px]"
                      style={{ animationDuration: '0.24s', animationDelay: `${i * 0.04}s` }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-xl"
                          style={{ background: `${meta.color}1f`, color: meta.color }}
                        >
                          <TabGlyph tab={tab} size={19} />
                        </span>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-white/25">
                          <path d="M7 17L17 7" />
                          <polyline points="8 7 17 7 17 16" />
                        </svg>
                      </div>
                      <p
                        className={`mt-3 leading-none text-white ${isIptv ? 'text-[22px] tracking-[0.06em]' : 'text-[26px]'}`}
                        style={{ fontFamily: display }}
                      >
                        {isIptv ? 'LIVE TV' : loading ? '—' : count}
                      </p>
                      <p className="mt-1.5 text-[9.5px] uppercase tracking-[0.16em] text-white/45" style={{ fontFamily: mono }}>
                        {isIptv ? 'IPTV channels' : `${meta.label} sources`}
                      </p>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Source shelves */}
            {!loading && totalSources === 0 ? (
              <div className="card mt-7 flex items-center gap-4 rounded-2xl p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#f87171]/10 text-[#f87171]">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white/90">Sources didn&apos;t load</p>
                  <p className="mt-0.5 text-[12px] leading-snug text-white/45">
                    Check your connection and pull down to refresh, or retry.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRefresh()}
                  className="press min-h-[44px] shrink-0 rounded-xl bg-accent px-4 text-[12.5px] font-semibold text-accent-ink"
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
                  <section key={tab} className="mt-7" aria-label={`${meta.label} sources`}>
                    <SectionHeader
                      color={meta.color}
                      title={meta.label}
                      count={list.length}
                      action={{ label: 'See all', onClick: () => onOpenVaultTab(tab) }}
                    />
                    {loading && list.length === 0 ? (
                      <ShelfSkeleton />
                    ) : (
                      <div className="shelf no-scrollbar">
                        {list.slice(0, SHELF_SIZE).map((source, i) => (
                          <ShelfCard
                            key={`${getValidSourceUrl(source) || source.name}:${i}`}
                            source={source}
                            tab={tab}
                            index={i}
                            onOpen={() => onOpenDetail(source, tab)}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => onOpenVaultTab(tab)}
                          aria-label={`See all ${meta.label} sources`}
                          className="press card flex h-[146px] w-[108px] shrink-0 flex-col items-center justify-center gap-2 rounded-2xl text-white/60"
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.04]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                          </span>
                          <span className="text-[9.5px] uppercase tracking-[0.12em]" style={{ fontFamily: mono }}>See all</span>
                        </button>
                      </div>
                    )}
                  </section>
                )
              })
            )}

            {/* Footer */}
            <footer className="mt-10 flex items-center justify-between gap-3 border-t border-white/[0.05] pt-5">
              <p className="text-[9.5px] uppercase tracking-[0.14em] text-white/25" style={{ fontFamily: mono }}>
                Perry Hub v2.1 · By Kuro
              </p>
              <p className="text-[9.5px] uppercase tracking-[0.14em] text-white/25" style={{ fontFamily: mono }}>
                M:{mangaSources.length} · A:{animeSources.length} · Alt:{altSources.length}
                {visibleSites.length > 0 ? ` · Mine:${visibleSites.length}` : ''}
              </p>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
