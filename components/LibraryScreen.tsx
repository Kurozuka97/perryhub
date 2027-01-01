'use client'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import {
  Tab,
  Source,
  UserSettings,
  BookmarkedSource,
  LibraryTab,
  TAB_META,
} from '@/lib/types'
import {
  Bookmark,
  ChevronDown,
  Grid2x2Plus,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react'
import SourceCard from './SourceCard'
import PullIndicator from './PullIndicator'
import Icon from './Icon'
import { GridCardSkeleton, ListRowSkeleton } from './Skeleton'
import { usePullToRefresh } from '@/hooks/usePullToRefresh'
import { getValidSourceUrl } from '@/lib/source-utils'
import {
  MAX_CUSTOM_SITES,
  customSiteToSource,
  visibleCustomSites,
} from '@/lib/custom-sites'
import { safeStorage } from '@/lib/storage'
import { clearSourceHealthCache } from '@/lib/source-health'
import { scheduleSearchCaretResync } from '@/lib/search-caret'
import type { DetailOrigin } from './SourceDetailSheet'

// IPTV (player, HLS, playlist code) is split into its own chunk and only
// fetched when the Live destination is opened.
const IPTVTab = dynamic(() => import('./IPTVTab'), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-6 pt-3 md:px-8" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, i) => (
        <ListRowSkeleton key={i} />
      ))}
    </div>
  ),
})

interface Props {
  tab: LibraryTab
  repos: Record<Tab, Source[]>
  loading: boolean
  settings: UserSettings
  onSave: (updates: Partial<UserSettings>) => void
  onOpenDetail: (source: Source, origin?: DetailOrigin) => void
  onBookmark: (source: Source) => void
  isBookmarked: (url: string) => boolean
  onRefresh: () => Promise<unknown>
  /** Opens the “Add site” dialog for My Sites. */
  onAddSite: () => void
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  perryId: string | null
  uid: string
}

type SortOption = 'default' | 'name' | 'lang' | 'version'
type ViewMode = 'grid' | 'list'

const PAGE_SIZE = 150
const SEARCH_DEBOUNCE_MS = 150
const VIEW_KEY = 'perry-vault-view'

const mono = 'var(--font-mono), monospace'

const GRID_CLASS = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-x-2.5 gap-y-5'

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'name', label: 'A–Z' },
  { value: 'lang', label: 'Lang' },
  { value: 'version', label: 'Version' },
]

function fuzzyMatch(str: string, query: string): boolean {
  if (!query) return true
  const s = str.toLowerCase()
  const q = query.toLowerCase()
  let si = 0
  for (let qi = 0; qi < q.length; qi++) {
    const idx = s.indexOf(q[qi], si)
    if (idx === -1) return false
    si = idx + 1
  }
  return true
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

function readView(): ViewMode {
  return safeStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`press-sm flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-medium transition-colors ${
        active
          ? 'border-accent/45 bg-accent/15 text-accent'
          : 'border-white/[0.08] bg-white/[0.04] text-white/60 hover:text-white'
      }`}
    >
      {children}
    </button>
  )
}

function LibraryHeader({
  title,
  color,
  count,
  action,
}: {
  title: string
  color: string
  count?: number
  action?: React.ReactNode
}) {
  return (
    <header className="section-heading relative shrink-0 overflow-hidden px-4 pb-2 pt-5 md:px-8 md:pt-8">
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
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-accent">Library</p>
          <div className="mt-1 flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: color, boxShadow: `0 0 10px ${color}66` }}
            />
            <h1 className="truncate text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#F5F5F7] md:text-[44px]">
              {title}
            </h1>
            {typeof count === 'number' && (
              <span className="pt-1 text-[13px] font-medium text-white/35" style={{ fontFamily: mono }}>
                {count}
              </span>
            )}
          </div>
        </div>
        {action}
      </div>
    </header>
  )
}

export default function LibraryScreen({
  tab,
  repos,
  loading,
  settings,
  onSave,
  onOpenDetail,
  onBookmark,
  isBookmarked,
  onRefresh,
  onAddSite,
  authMode,
  perryId,
  uid,
}: Props) {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortOption>('default')
  const [view, setView] = useState<ViewMode>(readView)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [healthEpoch, setHealthEpoch] = useState(0)
  const [retesting, setRetesting] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const retestTimer = useRef<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    return () => {
      if (retestTimer.current) window.clearTimeout(retestTimer.current)
    }
  }, [])

  useEffect(() => {
    setFiltersOpen(false)
  }, [tab])

  const handleRetestAll = useCallback(() => {
    clearSourceHealthCache()
    setHealthEpoch((epoch) => epoch + 1)
    setRetesting(true)
    if (retestTimer.current) window.clearTimeout(retestTimer.current)
    retestTimer.current = window.setTimeout(() => setRetesting(false), 2200)
  }, [])

  // Debounced search keeps typing responsive over 1k+ sources. Clearing the
  // field applies immediately so the list never flashes an empty 0-result state.
  useEffect(() => {
    const trimmed = searchInput.trim()
    if (!trimmed) {
      setSearch('')
      return
    }
    const timer = window.setTimeout(() => setSearch(trimmed), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const updateView = useCallback((next: ViewMode) => {
    setView(next)
    safeStorage.setItem(VIEW_KEY, next)
  }, [])

  const prefLang = settings.prefLang
  const showNSFW = settings.showNSFW
  const bookmarks = useMemo(() => settings.bookmarks || [], [settings.bookmarks])
  const customSites = useMemo(() => settings.customSites || [], [settings.customSites])
  const visibleSites = useMemo(() => visibleCustomSites(customSites, showNSFW), [customSites, showNSFW])

  // Reset pagination whenever the result set changes shape.
  useEffect(() => {
    setLimit(PAGE_SIZE)
  }, [tab, search, sort, prefLang, showNSFW])

  const isSearching = search.length > 0
  useEffect(() => {
    if (isSearching) setFiltersOpen(false)
  }, [isSearching])
  const pullEnabled = !isSearching && tab !== 'iptv'
  const pull = usePullToRefresh(onRefresh, pullEnabled)

  const langs = useMemo(() => {
    if (tab === 'bookmarks' || tab === 'iptv' || tab === 'mysites') return []
    const data = repos[tab as Tab] || []
    // 'all' is the sentinel for "no language filter" — a repo entry whose
    // lang is literally "all" (multi-language source) must not collide with it.
    // Language codes are displayed uppercase, so merge casings (pt-BR vs
    // pt-br) instead of showing two identical chips.
    const byCode = new Map<string, string>()
    for (const source of data) {
      const lang = source.lang
      if (!lang || lang.toLowerCase() === 'all') continue
      const code = lang.toLowerCase()
      if (!byCode.has(code)) byCode.set(code, lang)
    }
    return Array.from(byCode.values()).sort((a, b) => a.localeCompare(b))
  }, [repos, tab])

  const filtered = useMemo(() => {
    if (tab === 'iptv') return []

    const data: Source[] = tab === 'bookmarks'
      ? bookmarks.map(bookmarkToSource)
      : tab === 'mysites'
        ? visibleSites.map(customSiteToSource)
        : repos[tab as Tab] || []

    let result = data.filter((s) => {
      const matchSearch = fuzzyMatch(s.name, search) || fuzzyMatch(getValidSourceUrl(s) || '', search)
      const matchLang =
        tab === 'bookmarks' ||
        tab === 'mysites' ||
        prefLang === 'all' ||
        (s.lang || '').toLowerCase() === prefLang.toLowerCase()
      const matchNSFW = showNSFW || !s.nsfw
      return matchSearch && matchLang && matchNSFW
    })

    if (sort === 'name') result = [...result].sort((a, b) => a.name.localeCompare(b.name))
    else if (sort === 'lang')
      result = [...result].sort((a, b) => (a.lang || '').localeCompare(b.lang || ''))
    else if (sort === 'version')
      result = [...result].sort((a, b) => (b.version || '0').localeCompare(a.version || '0'))

    return result
  }, [repos, tab, search, sort, bookmarks, visibleSites, prefLang, showNSFW])

  const counts: Record<LibraryTab, number | undefined> = {
    manga: repos.manga.length,
    anime: repos.anime.length,
    alternative: repos.alternative.length,
    mysites: visibleSites.length,
    bookmarks: bookmarks.length,
    iptv: undefined,
  }

  const toggleIptvFavorite = useCallback(
    (url: string) => {
      const existing = settings.iptvFavorites || []
      const next = existing.includes(url)
        ? existing.filter((u) => u !== url)
        : [...existing, url]
      onSave({ iptvFavorites: next })
    },
    [settings.iptvFavorites, onSave],
  )

  const reorderIptvFavorites = useCallback(
    (next: string[]) => {
      onSave({ iptvFavorites: next })
    },
    [onSave],
  )

  const handleSearchChange = (value: string) => {
    setSearchInput(value)
    if (!value.trim()) setSearch('')
  }

  const clearSearch = () => {
    setSearchInput('')
    setSearch('')
  }

  const shown = filtered.slice(0, limit)
  const showsBookmarksTab = tab === 'bookmarks'
  const showsMysitesTab = tab === 'mysites'
  const activeColor = TAB_META[tab].color
  const sectionTitle = tab === 'bookmarks' ? 'Bookmarks' : tab === 'iptv' ? 'Live TV' : TAB_META[tab].label
  const listOrigin: DetailOrigin = showsBookmarksTab ? 'bookmarks' : showsMysitesTab ? 'mysites' : (tab as Tab)
  const sitesFull = customSites.length >= MAX_CUSTOM_SITES
  const headerCount = tab === 'iptv' ? undefined : isSearching ? filtered.length : counts[tab]
  const searchPlaceholder = `Search ${sectionTitle}…`
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label ?? 'Default'
  const showsLanguageFilter = !showsBookmarksTab && !showsMysitesTab && langs.length > 0
  const languageLabel = prefLang === 'all' ? 'All languages' : prefLang.toUpperCase()
  const filterSummary = showsLanguageFilter ? `${sortLabel} · ${languageLabel}` : sortLabel
  const activeFilterCount =
    (sort !== 'default' ? 1 : 0) + (showsLanguageFilter && prefLang !== 'all' ? 1 : 0)

  const addSiteAction = showsMysitesTab ? (
    <button
      type="button"
      onClick={onAddSite}
      disabled={sitesFull}
      className="btn-primary press-sm min-h-[44px] shrink-0 px-4 text-[13px] disabled:opacity-50"
    >
      <Icon icon={Plus} size="sm" />
      {sitesFull ? 'Site limit' : 'Add site'}
    </button>
  ) : undefined

  if (tab === 'iptv') {
    return (
      <div className="app-shell flex h-full min-h-0 flex-1 flex-col">
        <LibraryHeader title={sectionTitle} color={activeColor} />
        <IPTVTab
          favorites={settings.iptvFavorites || []}
          onToggleFavorite={toggleIptvFavorite}
          onReorderFavorites={reorderIptvFavorites}
        />
      </div>
    )
  }

  return (
    <div className="app-shell flex h-full min-h-0 flex-1 flex-col">
      <LibraryHeader title={sectionTitle} color={activeColor} count={headerCount} action={addSiteAction} />

      {/* Search + layout toggle stay outside the scroller. iOS WebKit draws
          the caret outside an input that lives inside a sticky/scrolling
          ancestor while the keyboard opens, so the scroller only wraps the
          results below. */}
      <div className="search-dock z-30 shrink-0 border-b border-white/[0.07]">
        <div className="mx-auto w-full max-w-6xl px-4 py-2.5 md:px-8">
          <div className="flex items-center gap-2">
            <div className="search-shell flex h-11 flex-1 items-center gap-2.5 rounded-full px-4">
              <Icon icon={Search} size="sm" className="search-shell-icon text-white/40" />
              <label htmlFor="library-search" className="sr-only">Search this section</label>
              <input
                id="library-search"
                type="search"
                value={searchInput}
                onChange={(e) => handleSearchChange(e.target.value)}
                onFocus={(e) => scheduleSearchCaretResync(e.currentTarget)}
                placeholder={searchPlaceholder}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                className="min-w-0 flex-1 bg-transparent text-[#F5F5F7] outline-none"
                style={{ fontSize: 16 }}
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/45 hover:text-white"
                >
                  <Icon icon={X} size="sm" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Result layout"
              className="flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.08] bg-white/[0.06] p-1"
            >
              <button
                type="button"
                onClick={() => updateView('grid')}
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                className={`press flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                  view === 'grid' ? 'bg-accent/20 text-accent' : 'text-white/45 hover:text-white/80'
                }`}
              >
                <Icon icon={LayoutGrid} size="md" />
              </button>
              <button
                type="button"
                onClick={() => updateView('list')}
                aria-label="List view"
                aria-pressed={view === 'list'}
                className={`press flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                  view === 'list' ? 'bg-accent/20 text-accent' : 'text-white/45 hover:text-white/80'
                }`}
              >
                <Icon icon={List} size="md" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        data-library-scroller
        {...pull.handlers}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <PullIndicator pull={pull.pull} refreshing={pull.refreshing} />

        <div className="dock-content mx-auto w-full max-w-6xl px-4 md:px-8">
        {/* Tap-to-expand filter bar: sort, language and health stay collapsed
            behind one summary so results start right below search. */}
        {!isSearching && (
          <div className="mt-3 max-w-[720px]">
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              aria-controls="library-filters-panel"
              className="library-filter-trigger press-sm flex min-h-[56px] w-full items-center gap-3 rounded-[22px] border border-white/[0.08] bg-white/[0.04] px-3.5 text-left transition-colors"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] border border-accent/20 bg-accent/15 text-accent">
                <Icon icon={SlidersHorizontal} size="sm" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#F5F5F7]">
                  Sort &amp; filters
                  {activeFilterCount > 0 && (
                    <span className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-accent">
                      {activeFilterCount} active
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-[11.5px] text-white/45">{filterSummary}</span>
              </span>
              {retesting && (
                <Icon icon={RefreshCw} size="xs" className="animate-spin-slow text-accent" />
              )}
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/50 transition-transform ${
                  filtersOpen ? 'rotate-180 text-accent' : ''
                }`}
              >
                <Icon icon={ChevronDown} size="sm" />
              </span>
            </button>

            {filtersOpen && (
              <div
                id="library-filters-panel"
                className="library-filter-panel mt-2 rounded-[22px] border border-white/[0.08] bg-white/[0.035] p-4"
              >
                <div className="space-y-4">
                  <section aria-labelledby="library-sort-label">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <p
                        id="library-sort-label"
                        className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/40"
                      >
                        Sort by
                      </p>
                      <span className="text-[11px] text-white/35">{sortLabel}</span>
                    </div>
                    <div
                      role="group"
                      aria-labelledby="library-sort-label"
                      className="library-sort-grid rounded-[16px] border border-white/[0.06] bg-black/25 p-1"
                    >
                      {SORT_OPTIONS.map((opt) => {
                        const active = sort === opt.value
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setSort(opt.value)}
                            aria-pressed={active}
                            className={`press-sm flex min-h-[44px] items-center justify-center rounded-[12px] px-2 text-[12.5px] font-medium transition-colors ${
                              active
                                ? 'bg-accent font-semibold'
                                : 'text-white/60 hover:bg-white/[0.05] hover:text-white'
                            }`}
                            style={active ? { color: 'var(--accent-ink)' } : undefined}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  </section>

                  {!showsBookmarksTab && !showsMysitesTab && (
                    <button
                      type="button"
                      onClick={handleRetestAll}
                      disabled={retesting}
                      className="press-sm flex min-h-[56px] w-full items-center gap-3 rounded-[16px] border border-accent/20 bg-accent/[0.07] px-3.5 text-left disabled:opacity-60"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-accent/15 text-accent">
                        <Icon
                          icon={RefreshCw}
                          size="sm"
                          className={retesting ? 'animate-spin-slow' : undefined}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-semibold text-accent">
                          {retesting ? 'Re-testing health…' : 'Re-test source health'}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-white/40">
                          {retesting ? 'Checking all sources now' : 'Refresh status for every source'}
                        </span>
                      </span>
                    </button>
                  )}

                  {showsLanguageFilter && (
                    <section aria-labelledby="library-lang-label">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p
                          id="library-lang-label"
                          className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/40"
                        >
                          Language
                        </p>
                        <span className="text-[11px] text-white/35">{languageLabel}</span>
                      </div>
                      <div
                        role="group"
                        aria-labelledby="library-lang-label"
                        className="library-lang-list flex flex-wrap gap-1.5"
                      >
                        <Chip active={prefLang === 'all'} onClick={() => onSave({ prefLang: 'all' })}>
                          All languages
                        </Chip>
                        {langs.map((lang) => {
                          const active = prefLang.toLowerCase() === lang.toLowerCase()
                          return (
                            <Chip
                              key={lang}
                              active={active}
                              onClick={() => onSave({ prefLang: active ? 'all' : lang })}
                            >
                              {lang.toUpperCase()}
                            </Chip>
                          )
                        })}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Results */}
        <div className="pt-3">
          {loading && !showsBookmarksTab && !showsMysitesTab ? (
            <div className={view === 'grid' ? GRID_CLASS : 'flex flex-col gap-2'} aria-hidden="true">
              {Array.from({ length: view === 'grid' ? 12 : 7 }).map((_, i) => (
                view === 'grid' ? <GridCardSkeleton key={i} /> : <ListRowSkeleton key={i} />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            showsBookmarksTab ? (
              <EmptyState
                icon={Bookmark}
                title="No bookmarks yet"
                hint="Open any source and tap Save to pin it here."
              />
            ) : showsMysitesTab ? (
              customSites.length === 0 ? (
                <EmptyState
                  icon={Grid2x2Plus}
                  title="No saved sites yet"
                  hint="Add any website you use — manga readers, anime streams, novels — and open it here, embedded or in a new tab. Your sites sync with your account and backups."
                  action={
                    <button
                      type="button"
                      onClick={onAddSite}
                      disabled={sitesFull}
                      className="btn-primary press mt-5 px-5 text-[14px] disabled:opacity-50"
                    >
                      <Icon icon={Plus} size="sm" />
                      Add your first site
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Grid2x2Plus}
                  title="No sites to show"
                  hint="Your saved sites are marked 18+. Turn on “Show 18+ sources” in Settings to see them."
                />
              )
            ) : (
              <EmptyState
                icon={Search}
                title="No results"
                hint={
                  isSearching
                    ? `Nothing matched “${search}”. Try another spelling or clear the search.`
                    : prefLang !== 'all'
                      ? 'No sources match this language filter. Switch to All languages.'
                      : 'Try a different search or sort.'
                }
              />
            )
          ) : (
            <>
              <div className={view === 'grid' ? GRID_CLASS : 'flex flex-col gap-2'}>
                {shown.map((source, i) => {
                  const url = getValidSourceUrl(source) || '#'
                  return (
                    <SourceCard
                      key={`${url}:${i}`}
                      source={source}
                      index={i}
                      tab={showsBookmarksTab ? undefined : tab}
                      variant={view}
                      onOpen={(s) => onOpenDetail(s, listOrigin)}
                      onBookmark={onBookmark}
                      bookmarked={isBookmarked(url)}
                      healthEpoch={healthEpoch}
                    />
                  )
                })}
              </div>
              {filtered.length > limit && (
                <LoadMoreButton
                  remaining={filtered.length - limit}
                  onClick={() => setLimit((l) => l + PAGE_SIZE)}
                />
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <footer className="mt-10 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-5">
          <span className="truncate text-[10.5px] text-white/35" style={{ fontFamily: mono }}>
            M:{counts.manga} · A:{counts.anime} · Alt:{counts.alternative} · Mine:{counts.mysites} · ★:{counts.bookmarks}
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-white/45">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: 'var(--accent)', boxShadow: '0 0 8px rgb(var(--accent-rgb) / 0.8)' }}
            />
            {perryId ? perryId : authMode === 'guest' ? 'Guest' : uid ? `${uid.substring(0, 8)}…` : '—'}
          </span>
        </footer>
        </div>
      </div>
    </div>
  )
}

function EmptyState({
  title,
  hint,
  action,
  icon: EmptyIcon = Search,
}: {
  title: string
  hint: string
  action?: React.ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="glass flex h-16 w-16 items-center justify-center rounded-full text-white/35">
        <Icon icon={EmptyIcon} size="lg" />
      </div>
      <p className="mt-4 text-[15px] font-semibold text-[#F5F5F7]">{title}</p>
      <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-white/45">{hint}</p>
      {action}
    </div>
  )
}

function LoadMoreButton({ remaining, onClick }: { remaining: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn-glass press mt-6 w-full text-[13.5px] text-white/80"
    >
      Load more — {remaining} remaining
    </button>
  )
}
