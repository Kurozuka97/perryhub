'use client'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  Tab,
  Source,
  UserSettings,
  BookmarkedSource,
  VaultTab,
  VAULT_TABS,
  TAB_META,
} from '@/lib/types'
import { Bookmark, Grid2x2Plus, LayoutGrid, List, Plus, RefreshCw, Search, X, type LucideIcon } from 'lucide-react'
import BrandMark from './BrandMark'
import SourceCard from './SourceCard'
import PullIndicator from './PullIndicator'
import Icon from './Icon'
import TabGlyph from './TabGlyph'
import { GridCardSkeleton, ListRowSkeleton } from './Skeleton'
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
        <ListRowSkeleton key={i} />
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

const GRID_CLASS = 'grid grid-cols-3 gap-x-2.5 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7'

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
      className={`press-sm flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-medium transition-colors ${
        active
          ? 'border-accent/45 bg-accent/15 text-accent'
          : 'border-white/[0.08] bg-white/[0.04] text-white/60 hover:text-white'
      }`}
    >
      {color ? (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: active ? 'var(--accent)' : color }}
        />
      ) : null}
      {children}
    </button>
  )
}

function VaultSectionHeader({ color, title, count }: { color: string; title: string; count: number }) {
  return (
    <div className="glass sticky top-0 z-10 -mx-4 mb-4 mt-1 flex items-center gap-2.5 border-b border-white/[0.06] px-4 py-3 md:-mx-8 md:px-8">
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: color, boxShadow: `0 0 10px ${color}66` }}
      />
      <h2 className="truncate text-[20px] font-semibold leading-none tracking-[-0.02em] text-[#F5F5F7]">
        {title}
      </h2>
      <span className="pt-0.5 text-[12px] font-medium text-white/35" style={{ fontFamily: mono }}>
        {count}
      </span>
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
  const tabsListRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Partial<Record<VaultTab, HTMLButtonElement | null>>>({})
  const reduceMotion = useReducedMotion()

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

  // Keep the active section capsule visible in the scrollable tab strip
  // (e.g. opening straight into IPTV / My Sites on a narrow phone).
  useEffect(() => {
    if (!open) return
    const list = tabsListRef.current
    const el = tabRefs.current[activeTab]
    if (!list || !el) return
    const frame = window.requestAnimationFrame(() => {
      const listRect = list.getBoundingClientRect()
      const tabRect = el.getBoundingClientRect()
      if (tabRect.left < listRect.left + 12 || tabRect.right > listRect.right - 12) {
        el.scrollIntoView({
          inline: 'center',
          block: 'nearest',
          behavior: reduceMotion ? 'auto' : 'smooth',
        })
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open, activeTab, reduceMotion])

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
  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 32, stiffness: 420 }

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
            <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-3 md:px-8 md:pt-5">
              <div className="flex min-w-0 items-center gap-3">
                <BrandMark size={34} />
                <div className="min-w-0">
                  <p className="text-[12px] font-medium leading-none text-white/40">Perry Hub</p>
                  <h1 className="mt-1 text-[28px] font-semibold leading-none tracking-[-0.03em] text-[#F5F5F7] md:text-[34px]">
                    Library
                  </h1>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close the Vault"
                className="press glass flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.09] text-white/75 hover:text-white"
              >
                <Icon icon={X} size="md" />
              </button>
            </div>

            {/* Section capsules */}
            <div className="shrink-0 px-4 pb-2 pt-3 md:px-8">
              <div
                ref={tabsListRef}
                role="tablist"
                aria-label="Vault sections"
                className="no-scrollbar -mx-4 flex overflow-x-auto overscroll-x-contain px-4 pb-1 md:mx-0 md:px-0"
              >
                <div className="glass flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.08] p-1.5">
                  {VAULT_TABS.map((tab) => {
                    const active = activeTab === tab
                    const meta = TAB_META[tab]
                    return (
                      <button
                        key={tab}
                        ref={(node) => {
                          tabRefs.current[tab] = node
                        }}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        id={`vault-tab-${tab}`}
                        onClick={() => handleTabClick(tab)}
                        className={`press-sm relative flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium outline-offset-2 transition-colors ${
                          active ? 'text-[#F5F5F7]' : 'text-white/55 hover:text-white/90'
                        }`}
                      >
                        {active && (
                          <motion.span
                            aria-hidden="true"
                            layoutId="vault-tab-pill"
                            transition={pillTransition}
                            className="absolute inset-0 rounded-full border border-white/[0.12] bg-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                          />
                        )}
                        <span className={`relative ${active ? 'text-accent' : 'text-white/45'}`}>
                          <TabGlyph tab={tab} size={14} filled={active} />
                        </span>
                        <span className="relative">{meta.label}</span>
                        {counts[tab] !== undefined && (
                          <span
                            className="relative text-[11px] text-white/35"
                            style={{ fontFamily: mono, opacity: active ? 0.8 : 0.65 }}
                          >
                            {counts[tab]}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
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
                    <div className="glass flex h-11 flex-1 items-center gap-2.5 rounded-full border border-white/[0.08] px-4 transition-colors focus-within:border-accent/55">
                      <Icon icon={Search} size="sm" className="text-white/40" />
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
                        className="min-w-0 flex-1 bg-transparent text-[#F5F5F7] outline-none placeholder:text-white/35"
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
                      className="glass flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.08] p-1"
                    >
                      <button
                        type="button"
                        onClick={() => updateView('grid')}
                        aria-label="Grid view"
                        aria-pressed={view === 'grid'}
                        className={`press flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                          view === 'grid' ? 'bg-white/[0.14] text-accent' : 'text-white/45 hover:text-white/80'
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
                          view === 'list' ? 'bg-white/[0.14] text-accent' : 'text-white/45 hover:text-white/80'
                        }`}
                      >
                        <Icon icon={List} size="md" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Filter capsules — sort + language (replaces dropdowns) */}
                {!isSearching && (
                  <div className="shrink-0 pb-2.5">
                    <div className="no-scrollbar flex items-center gap-2 overflow-x-auto overscroll-x-contain px-4 pb-0.5 md:px-8">
                      {showsMysitesTab && (
                        <>
                          <button
                            type="button"
                            onClick={onAddSite}
                            disabled={sitesFull}
                            className="btn-primary press-sm min-h-[44px] shrink-0 px-4 text-[13px] disabled:opacity-50"
                          >
                            <Icon icon={Plus} size="sm" />
                            {sitesFull ? 'My Sites full' : 'Add site'}
                          </button>
                          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-white/[0.08]" />
                        </>
                      )}
                      {SORT_OPTIONS.map((opt) => (
                        <Chip key={opt.value} active={sort === opt.value} onClick={() => setSort(opt.value)}>
                          {opt.value === 'default' ? 'Sort · ' : ''}{opt.label}
                        </Chip>
                      ))}

                      {!showsBookmarksTab && !showsMysitesTab && (
                        <>
                          <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-white/[0.08]" />
                          <button
                            type="button"
                            onClick={handleRetestAll}
                            disabled={retesting}
                            className="btn-glass press-sm min-h-[44px] shrink-0 px-4 text-[12.5px] text-accent disabled:opacity-60"
                          >
                            <Icon icon={RefreshCw} size="xs" className={retesting ? 'animate-spin-slow' : undefined} />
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
                        icon={Search}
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
                        {Array.from({ length: view === 'grid' ? 12 : 7 }).map((_, i) => (
                          view === 'grid' ? <GridCardSkeleton key={i} /> : <ListRowSkeleton key={i} />
                        ))}
                      </div>
                    </>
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
                  className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-2.5 md:px-8"
                  style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
                >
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
                </div>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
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
