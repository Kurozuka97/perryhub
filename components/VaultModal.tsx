'use client'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Tab,
  Source,
  UserSettings,
  BookmarkedSource,
  VaultTab,
  VAULT_TABS,
  TAB_META,
} from '@/lib/types'
import SourceCard from './SourceCard'
import PullIndicator from './PullIndicator'
import { useDialog } from '@/hooks/useDialog'
import { usePullToRefresh } from '@/hooks/usePullToRefresh'
import { getValidSourceUrl } from '@/lib/source-utils'
import {
  MAX_CUSTOM_SITES,
  customSiteToSource,
  visibleCustomSites,
} from '@/lib/custom-sites'
import { safeStorage } from '@/lib/storage'
import { clearSourceHealthCache } from '@/lib/source-health'
import type { DetailOrigin } from './SourceDetailSheet'

// IPTV (player, HLS, playlist code) is split into its own chunk and only
// fetched when the IPTV tab is opened.
const IPTVTab = dynamic(() => import('./IPTVTab'), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-6 pt-3 md:px-8" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-[68px] animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.03]" />
      ))}
    </div>
  ),
})

interface Props {
  open: boolean
  onClose: () => void
  initialTab?: VaultTab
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
type SearchTab = Tab | 'mysites'

const PAGE_SIZE = 150
const SEARCH_DEBOUNCE_MS = 150
const VIEW_KEY = 'perry-vault-view'

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

const GRID_CLASS = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'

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
  color,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  color?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`press-sm flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[10.5px] uppercase tracking-[0.08em] ${
        active
          ? 'border-transparent bg-accent font-semibold text-accent-ink'
          : 'border-white/[0.08] bg-white/[0.03] text-white/60'
      }`}
      style={{ fontFamily: mono }}
    >
      {color ? (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: active ? 'var(--accent-ink)' : color, opacity: active ? 0.7 : 1 }}
        />
      ) : null}
      {children}
    </button>
  )
}

function VaultSectionHeader({ color, title, count }: { color: string; title: string; count: number }) {
  return (
    <div className="glass sticky top-0 z-10 -mx-4 mb-3 flex items-center gap-2.5 border-b border-white/[0.05] px-4 py-3 md:-mx-8 md:px-8">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
      <h2 className="truncate text-[19px] leading-none tracking-[0.1em] text-white/95" style={{ fontFamily: display }}>
        {title}
      </h2>
      <span className="text-[10px] text-white/35" style={{ fontFamily: mono }}>{count}</span>
    </div>
  )
}

export default function VaultModal({
  open,
  onClose,
  initialTab,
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
  const [activeTab, setActiveTab] = useState<VaultTab>(initialTab ?? 'manga')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortOption>('default')
  const [view, setView] = useState<ViewMode>(readView)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [healthEpoch, setHealthEpoch] = useState(0)
  const [retesting, setRetesting] = useState(false)
  const retestTimer = useRef<number | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  useDialog(open, onClose, dialogRef)

  useEffect(() => {
    return () => {
      if (retestTimer.current) window.clearTimeout(retestTimer.current)
    }
  }, [])

  const handleRetestAll = useCallback(() => {
    clearSourceHealthCache()
    setHealthEpoch((epoch) => epoch + 1)
    setRetesting(true)
    if (retestTimer.current) window.clearTimeout(retestTimer.current)
    retestTimer.current = window.setTimeout(() => setRetesting(false), 2200)
  }, [])

  useEffect(() => {
    if (open && initialTab) setActiveTab(initialTab)
  }, [open, initialTab])

  // Debounced search keeps typing responsive over 1k+ sources.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS)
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
  }, [activeTab, search, sort, prefLang, showNSFW])

  const isSearching = search.length > 0
  const pullEnabled = !isSearching && activeTab !== 'iptv'
  const pull = usePullToRefresh(onRefresh, pullEnabled)

  const langs = useMemo(() => {
    if (activeTab === 'bookmarks' || activeTab === 'iptv' || activeTab === 'mysites') return []
    const data = repos[activeTab as Tab] || []
    // 'all' is the sentinel for "no language filter" — a repo entry whose
    // lang is literally "all" (multi-language source) must not collide with it.
    return Array.from(
      new Set(data.map((s) => s.lang).filter((lang): lang is string => Boolean(lang) && lang.toLowerCase() !== 'all')),
    ).sort()
  }, [repos, activeTab])

  const crossTabGroups = useMemo(() => {
    if (!isSearching) return [] as { tab: SearchTab; items: Source[] }[]
    const allTabs: Tab[] = ['manga', 'anime', 'alternative']
    const repoGroups = allTabs.map((tab) => ({
      tab: tab as SearchTab,
      items: (repos[tab] || []).filter((s) => {
        const matchSearch = fuzzyMatch(s.name, search)
        const matchNSFW = showNSFW || !s.nsfw
        return matchSearch && matchNSFW
      }),
    }))
    const siteGroup = {
      tab: 'mysites' as SearchTab,
      items: visibleSites
        .map(customSiteToSource)
        .filter((s) => fuzzyMatch(s.name, search) || fuzzyMatch(getValidSourceUrl(s) || '', search)),
    }
    return [...repoGroups, siteGroup].filter((group) => group.items.length > 0)
  }, [repos, search, isSearching, showNSFW, visibleSites])

  const crossTabTotal = useMemo(
    () => crossTabGroups.reduce((sum, group) => sum + group.items.length, 0),
    [crossTabGroups],
  )

  const visibleGroups = useMemo(() => {
    if (!isSearching) return [] as { tab: SearchTab; items: Source[]; visible: Source[] }[]
    let remaining = limit
    return crossTabGroups
      .map((group) => {
        const visible = group.items.slice(0, Math.max(0, remaining))
        remaining -= visible.length
        return { ...group, visible }
      })
      .filter((group) => group.visible.length > 0)
  }, [isSearching, crossTabGroups, limit])

  const filtered = useMemo(() => {
    if (isSearching || activeTab === 'iptv') return []

    const data: Source[] = activeTab === 'bookmarks'
      ? bookmarks.map(bookmarkToSource)
      : activeTab === 'mysites'
        ? visibleSites.map(customSiteToSource)
        : repos[activeTab as Tab] || []

    let result = data.filter((s) => {
      const matchSearch = fuzzyMatch(s.name, search)
      const matchLang = activeTab === 'bookmarks' || activeTab === 'mysites' || prefLang === 'all' || s.lang === prefLang
      const matchNSFW = showNSFW || !s.nsfw
      return matchSearch && matchLang && matchNSFW
    })

    if (sort === 'name') result = [...result].sort((a, b) => a.name.localeCompare(b.name))
    else if (sort === 'lang')
      result = [...result].sort((a, b) => (a.lang || '').localeCompare(b.lang || ''))
    else if (sort === 'version')
      result = [...result].sort((a, b) => (b.version || '0').localeCompare(a.version || '0'))

    return result
  }, [repos, activeTab, search, sort, bookmarks, visibleSites, isSearching, prefLang, showNSFW])

  const counts: Record<VaultTab, number | undefined> = {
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

  const handleTabClick = (tab: VaultTab) => {
    setActiveTab(tab)
    if (searchInput || search) {
      setSearchInput('')
      setSearch('')
    }
  }

  const clearSearch = () => {
    setSearchInput('')
    setSearch('')
  }

  const shown = filtered.slice(0, limit)
  const showsBookmarksTab = activeTab === 'bookmarks'
  const showsMysitesTab = activeTab === 'mysites'
  const activeColor = TAB_META[activeTab].color
  const sectionTitle = showsBookmarksTab ? 'Your bookmarks' : activeTab === 'iptv' ? 'IPTV' : TAB_META[activeTab].label
  const listOrigin: DetailOrigin = showsBookmarksTab ? 'bookmarks' : showsMysitesTab ? 'mysites' : (activeTab as Tab)
  const sitesFull = customSites.length >= MAX_CUSTOM_SITES

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="The Vault — source browser"
          tabIndex={-1}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 14 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="app-shell fixed inset-0 z-[100] flex flex-col outline-none"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingLeft: 'env(safe-area-inset-left)',
            paddingRight: 'env(safe-area-inset-right)',
          }}
        >
          <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col">
            {/* Top bar */}
            <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-3 md:px-8">
              <div className="min-w-0">
                <p className="hidden text-[9.5px] uppercase tracking-[0.22em] text-white/35 md:block" style={{ fontFamily: mono }}>
                  Archive access
                </p>
                <h1 className="text-[30px] leading-none tracking-[0.08em] text-white md:text-[36px]" style={{ fontFamily: display }}>
                  VAULT
                </h1>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close the Vault"
                className="press flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/70 hover:text-white"
              >
                <svg width="13" height="13" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                  <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            {/* Segmented section tabs with counts */}
            <div className="shrink-0 px-4 pb-2 pt-2.5 md:px-8">
              <div
                role="tablist"
                aria-label="Vault sections"
                className="no-scrollbar flex gap-2 overflow-x-auto overscroll-x-contain pb-0.5"
              >
                {VAULT_TABS.map((tab) => {
                  const active = activeTab === tab
                  const meta = TAB_META[tab]
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      id={`vault-tab-${tab}`}
                      onClick={() => handleTabClick(tab)}
                      className={`press-sm flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border px-4 text-[11px] uppercase tracking-[0.1em] ${
                        active
                          ? 'border-transparent bg-accent font-semibold text-accent-ink'
                          : 'border-white/[0.08] bg-white/[0.03] text-white/60'
                      }`}
                      style={{ fontFamily: mono }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: active ? 'var(--accent-ink)' : meta.color, opacity: active ? 0.7 : 1 }}
                      />
                      {meta.label}
                      {counts[tab] !== undefined && (
                        <span className="opacity-60">{counts[tab]}</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {activeTab === 'iptv' && !isSearching ? (
              <IPTVTab
                favorites={settings.iptvFavorites || []}
                onToggleFavorite={toggleIptvFavorite}
                onReorderFavorites={reorderIptvFavorites}
              />
            ) : (
              <>
                {/* Search + layout toggle */}
                <div className="shrink-0 px-4 pb-2 md:px-8">
                  <div className="flex items-center gap-2">
                    <div className="flex h-11 flex-1 items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.05] px-3.5 transition-colors focus-within:border-accent/50">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="shrink-0 text-white/40">
                        <circle cx="11" cy="11" r="7.5" />
                        <path d="m21 21-4.35-4.35" />
                      </svg>
                      <label htmlFor="vault-search" className="sr-only">Search archives</label>
                      <input
                        id="vault-search"
                        type="search"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder={isSearching ? 'Searching every section…' : 'Search the Vault…'}
                        autoCapitalize="none"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                        enterKeyHint="search"
                        className="min-w-0 flex-1 bg-transparent text-white/90 outline-none placeholder:text-white/35"
                        style={{ fontSize: 16 }}
                      />
                      {searchInput && (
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
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label="Result layout"
                      className="flex shrink-0 items-center gap-0.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => updateView('grid')}
                        aria-label="Grid view"
                        aria-pressed={view === 'grid'}
                        className={`press flex h-10 w-10 items-center justify-center rounded-[14px] ${
                          view === 'grid' ? 'bg-accent/15 text-accent' : 'text-white/45'
                        }`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
                          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
                          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
                          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateView('list')}
                        aria-label="List view"
                        aria-pressed={view === 'list'}
                        className={`press flex h-10 w-10 items-center justify-center rounded-[14px] ${
                          view === 'list' ? 'bg-accent/15 text-accent' : 'text-white/45'
                        }`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                          <line x1="8" y1="6" x2="21" y2="6" />
                          <line x1="8" y1="12" x2="21" y2="12" />
                          <line x1="8" y1="18" x2="21" y2="18" />
                          <circle cx="3.5" cy="6" r="1" fill="currentColor" stroke="none" />
                          <circle cx="3.5" cy="12" r="1" fill="currentColor" stroke="none" />
                          <circle cx="3.5" cy="18" r="1" fill="currentColor" stroke="none" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Filter chips — sort + language (replaces dropdowns) */}
                {!isSearching && (
                  <div className="shrink-0 pb-2.5">
                    <div className="no-scrollbar flex items-center gap-2 overflow-x-auto overscroll-x-contain px-4 pb-0.5 md:px-8">
                      {showsMysitesTab && (
                        <>
                          <button
                            type="button"
                            onClick={onAddSite}
                            disabled={sitesFull}
                            className="press-sm flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-transparent bg-accent px-3.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-accent-ink disabled:opacity-50"
                            style={{ fontFamily: mono }}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                              <path d="M12 5v14M5 12h14" />
                            </svg>
                            {sitesFull ? 'My Sites full' : 'Add site'}
                          </button>
                          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-white/[0.08]" />
                        </>
                      )}
                      {SORT_OPTIONS.map((opt) => (
                        <Chip key={opt.value} active={sort === opt.value} onClick={() => setSort(opt.value)}>
                          {opt.value === 'default' ? 'Sort' : ''}{opt.value === 'default' ? ' · ' : ''}{opt.label}
                        </Chip>
                      ))}

                      {!showsBookmarksTab && !showsMysitesTab && (
                        <>
                          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-white/[0.08]" />
                          <button
                            type="button"
                            onClick={handleRetestAll}
                            disabled={retesting}
                            className="press-sm flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-accent/25 bg-accent/[0.08] px-3.5 text-[10.5px] uppercase tracking-[0.08em] text-accent disabled:opacity-60"
                            style={{ fontFamily: mono }}
                          >
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                              className={retesting ? 'animate-spin-slow' : undefined}
                            >
                              <path d="M23 4v6h-6" />
                              <path d="M1 20v-6h6" />
                              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                            </svg>
                            {retesting ? 'Re-testing…' : 'Re-test health'}
                          </button>
                        </>
                      )}

                      {!showsBookmarksTab && langs.length > 0 && (
                        <>
                          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-white/[0.08]" />
                          <Chip active={prefLang === 'all'} onClick={() => onSave({ prefLang: 'all' })}>
                            All langs
                          </Chip>
                          {langs.map((lang) => (
                            <Chip
                              key={lang}
                              active={prefLang === lang}
                              onClick={() => onSave({ prefLang: prefLang === lang ? 'all' : lang })}
                            >
                              {lang.toUpperCase()}
                            </Chip>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Scrollable results */}
                <div
                  {...pull.handlers}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-8"
                >
                  <PullIndicator pull={pull.pull} refreshing={pull.refreshing} />

                  {isSearching ? (
                    crossTabTotal === 0 ? (
                      <EmptyState
                        title="No results"
                        hint={`Nothing matched “${search}”. Try another spelling or clear the search.`}
                      />
                    ) : (
                      <>
                        {visibleGroups.map((group) => {
                          const meta = TAB_META[group.tab]
                          return (
                            <section key={group.tab} aria-label={`${meta.label} results`} className="pb-4">
                              <VaultSectionHeader color={meta.color} title={meta.label} count={group.items.length} />
                              <div className={view === 'grid' ? GRID_CLASS : 'flex flex-col gap-2'}>
                                {group.visible.map((source, i) => {
                                  const url = getValidSourceUrl(source) || '#'
                                  return (
                                    <SourceCard
                                      key={`${url}:${i}`}
                                      source={source}
                                      index={i}
                                      tab={group.tab}
                                      variant={view}
                                      onOpen={(s) => onOpenDetail(s, group.tab)}
                                      onBookmark={onBookmark}
                                      bookmarked={isBookmarked(url)}
                                      healthEpoch={healthEpoch}
                                    />
                                  )
                                })}
                              </div>
                            </section>
                          )
                        })}
                        {crossTabTotal > limit && (
                          <LoadMoreButton
                            remaining={crossTabTotal - limit}
                            onClick={() => setLimit((l) => l + PAGE_SIZE)}
                          />
                        )}
                      </>
                    )
                  ) : loading && !showsBookmarksTab && !showsMysitesTab ? (
                    <>
                      <VaultSectionHeader color={activeColor} title={sectionTitle} count={0} />
                      <div className={view === 'grid' ? GRID_CLASS : 'flex flex-col gap-2'} aria-hidden="true">
                        {Array.from({ length: view === 'grid' ? 9 : 7 }).map((_, i) => (
                          <div
                            key={i}
                            className={`animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.03] ${
                              view === 'grid' ? 'h-[156px]' : 'h-[68px]'
                            }`}
                          />
                        ))}
                      </div>
                    </>
                  ) : filtered.length === 0 ? (
                    showsBookmarksTab ? (
                      <EmptyState
                        title="No bookmarks yet"
                        hint="Open any source and tap Save to pin it here."
                      />
                    ) : showsMysitesTab ? (
                      customSites.length === 0 ? (
                        <EmptyState
                          title="No saved sites yet"
                          hint="Add any website you use — manga readers, anime streams, novels — and open it here, embedded or in a new tab. Your sites sync with your account and backups."
                          action={
                            <button
                              type="button"
                              onClick={onAddSite}
                              disabled={sitesFull}
                              className="press mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-accent px-5 text-[12.5px] font-semibold text-accent-ink disabled:opacity-50"
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                                <path d="M12 5v14M5 12h14" />
                              </svg>
                              Add your first site
                            </button>
                          }
                        />
                      ) : (
                        <EmptyState
                          title="No sites to show"
                          hint="Your saved sites are marked 18+. Turn on “Show 18+ sources” in Settings to see them."
                        />
                      )
                    ) : (
                      <EmptyState
                        title="No results"
                        hint={
                          prefLang !== 'all'
                            ? 'No sources match this language filter. Switch to All langs.'
                            : 'Try a different search or sort.'
                        }
                      />
                    )
                  ) : (
                    <>
                      <VaultSectionHeader color={activeColor} title={sectionTitle} count={filtered.length} />
                      <div className={view === 'grid' ? GRID_CLASS : 'flex flex-col gap-2'}>
                        {shown.map((source, i) => {
                          const url = getValidSourceUrl(source) || '#'
                          return (
                            <SourceCard
                              key={`${url}:${i}`}
                              source={source}
                              index={i}
                              tab={showsBookmarksTab ? undefined : activeTab}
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
                <div
                  className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.05] px-4 py-2.5 md:px-8"
                  style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
                >
                  <span className="truncate text-[9.5px] uppercase tracking-[0.12em] text-white/35" style={{ fontFamily: mono }}>
                    M:{counts.manga} · A:{counts.anime} · Alt:{counts.alternative} · Mine:{counts.mysites} · ★:{counts.bookmarks}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[9.5px] uppercase tracking-[0.12em] text-white/40" style={{ fontFamily: mono }}>
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--accent)' }} />
                    {perryId ? perryId : authMode === 'guest' ? 'Guest' : uid ? `${uid.substring(0, 8)}…` : '—'}
                  </span>
                </div>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function EmptyState({ title, hint, action }: { title: string; hint: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/[0.07] bg-white/[0.03] text-white/30">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7.5" />
          <path d="m21 21-4.35-4.35" />
        </svg>
      </div>
      <p className="mt-4 text-sm font-medium text-white/75">{title}</p>
      <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-white/40">{hint}</p>
      {action}
    </div>
  )
}

function LoadMoreButton({ remaining, onClick }: { remaining: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press mt-5 min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] text-[10.5px] uppercase tracking-[0.12em] text-accent"
      style={{ fontFamily: mono }}
    >
      Load more — {remaining} remaining
    </button>
  )
}
