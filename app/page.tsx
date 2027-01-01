'use client'
import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import { MotionConfig } from 'framer-motion'
import { LoaderCircle } from 'lucide-react'
import Navbar from '@/components/Navbar'
import HomeScreen from '@/components/HomeScreen'
import MobileTabBar from '@/components/MobileTabBar'
import AuthScreen from '@/components/AuthScreen'
import BrandMark from '@/components/BrandMark'
import SourceDetailSheet, { type DetailOrigin } from '@/components/SourceDetailSheet'
import CustomSiteDialog from '@/components/CustomSiteDialog'
import { useFirebase } from '@/hooks/useFirebase'
import { useRepos } from '@/hooks/useRepos'
import { useLandscapeHeader } from '@/hooks/useLandscapeHeader'
import { CustomSite, Destination, LibraryTab, LIBRARY_TABS, Source } from '@/lib/types'
import { applyAccent } from '@/lib/accent'
import { DEAD_CODES, DIRECT_FALLBACK_CODES } from '@/lib/proxy-codes'
import { getValidSourceUrl } from '@/lib/source-utils'
import { customSiteToSource, findCustomSiteByUrl } from '@/lib/custom-sites'
import { isPublicHttpUrl } from '@/lib/net'
import { themeColorFor } from '@/lib/pwa'

// Heavy, lazily-mounted screens and overlays are split out of the initial bundle.
const LibraryScreen = dynamic(() => import('@/components/LibraryScreen'))
const SettingsPanel = dynamic(() => import('@/components/SettingsPanel'))

const EMBED_UNSUPPORTED_CODE = 'UPSTREAM_EMBED_UNSUPPORTED'
// The proxy pre-check is silent; never let a hung probe stall opening a source
// on a slow cellular connection — fall back to a direct frame after this.
const PRECHECK_TIMEOUT_MS = 8_000

type SourceStatus = 'idle' | 'loading' | 'live' | 'error'

export default function Home() {
  const {
    user, settings, saveSettings, status,
    authMode, perryId, guestDataPending,
    register, login, continueAsGuest, logout, deleteAccount, changePassword,
    toggleBookmark, isBookmarked, addRecent, updateRecentNote,
  } = useFirebase()
  const { repos, loading, refresh } = useRepos()

  /** Active library destination; `null` renders Home. */
  const [activeTab, setActiveTab] = useState<LibraryTab | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const pendingShortcutRef = useRef<LibraryTab | null>(null)
  const [detail, setDetail] = useState<{ source: Source; origin?: DetailOrigin } | null>(null)
  /** My Sites add/edit dialog; `site: null` means adding a new site. */
  const [siteEditor, setSiteEditor] = useState<{ site: CustomSite | null } | null>(null)
  // iframeSrc is the fully-resolved URL set only after proxy/direct decision is made
  const [iframeSrc, setIframeSrc] = useState('')
  const [frameRevision, setFrameRevision] = useState(0)
  const [frameUrl, setFrameUrl] = useState('')
  const [rawUrl, setRawUrl] = useState('')
  const [isDirect, setIsDirect] = useState(false)
  const [sourceName, setSourceName] = useState('')
  const [sourceStatus, setSourceStatus] = useState<SourceStatus>('idle')
  const [embedIssue, setEmbedIssue] = useState('')
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const proxyCheckControllerRef = useRef<AbortController | null>(null)
  const landscapeHeader = useLandscapeHeader(activeTab, !!frameUrl)

  // Theme: CSS variables are read from <html> so portaled surfaces (detail
  // sheet, pickers, IPTV player) inherit the accent and AMOLED background.
  useEffect(() => {
    const root = document.documentElement
    applyAccent(root, settings.accent)
    if (settings.amoled) root.dataset.amoled = 'true'
    else delete root.dataset.amoled

    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta) themeMeta.setAttribute('content', themeColorFor(settings))
  }, [settings])

  // Home Screen shortcuts (`/?open=iptv` etc.) — remember the requested
  // destination and open it once the user is signed in. The URL parameter is
  // only stripped once the shortcut is actually handled, so a reload on the
  // sign-in screen keeps the shortcut alive.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const open = params.get('open')
    if (!open || !(LIBRARY_TABS as readonly string[]).includes(open)) return
    pendingShortcutRef.current = open as LibraryTab
  }, [])

  useEffect(() => {
    if (!pendingShortcutRef.current) return
    if (authMode !== 'guest' && authMode !== 'user') return
    const tab = pendingShortcutRef.current
    pendingShortcutRef.current = null
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.has('open')) {
        params.delete('open')
        const query = params.toString()
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
        )
      }
    }
    setActiveTab(tab)
  }, [authMode])

  const handleSelect = useCallback(
    async (url: string, name: string, recordVisit = true) => {
      if (!isPublicHttpUrl(url)) return

      // Cancel any ongoing proxy check
      proxyCheckControllerRef.current?.abort()
      const controller = new AbortController()
      proxyCheckControllerRef.current = controller

      // Reset — keep iframe hidden on about:blank while we decide proxy vs direct
      setRawUrl(url)
      setFrameUrl(url)
      setIframeSrc('about:blank')
      setFrameRevision((revision) => revision + 1)
      setIsDirect(false)
      setSourceName(name)
      setSourceStatus('loading')
      setEmbedIssue('')

      // Add to recents (fire-and-forget). Custom sites count as sources too,
      // so their icon (emoji / iconUrl / nsfw flag) carries over into recents.
      const customSources = (settings.customSites || []).map(customSiteToSource)
      const allSources = [...repos.manga, ...repos.anime, ...repos.alternative, ...customSources]
      let normalizedUrl = url
      try {
        normalizedUrl = new URL(url).href
      } catch {
        // keep the original string for matching
      }
      const matched = allSources.find((s) => {
        const candidate = getValidSourceUrl(s)
        return candidate === url || candidate === normalizedUrl
      })
      if (recordVisit) void addRecent({
        url,
        name,
        lang: matched?.lang || '',
        nsfw: matched?.nsfw || 0,
        ...(matched?.pkg ? { pkg: matched.pkg } : {}),
        ...(matched?.iconUrl ? { iconUrl: matched.iconUrl } : {}),
        ...(matched?.emoji ? { emoji: matched.emoji } : {}),
      }).catch(() => {})

      // Decide proxy vs direct — fully resolve before touching the iframe
      let direct = false
      let embedMessage = ''

      const isHttps = url.startsWith('https:')

      if (isHttps) {
        // Silent proxy pre-check — only reads headers, never shows anything to the user
        const timeoutId = window.setTimeout(() => controller.abort(), PRECHECK_TIMEOUT_MS)
        try {
          let errorCode = ''
          let errorMessage = ''
          try {
            const res = await fetch(
              `/api/proxy?url=${encodeURIComponent(url)}`,
              { signal: controller.signal },
            )
            errorCode = res.headers.get('x-proxy-error-code') || ''
            errorMessage = decodeURIComponent(res.headers.get('x-proxy-error-message') || '')
            controller.abort()
          } catch (err: unknown) {
            if (!(err instanceof DOMException && err.name === 'AbortError')) throw err
          }

          if (errorCode === EMBED_UNSUPPORTED_CODE) {
            embedMessage = errorMessage
          } else if (DIRECT_FALLBACK_CODES.has(errorCode)) {
            direct = true
          } else if (errorCode && DEAD_CODES.has(errorCode)) {
            // Genuinely unreachable — show the dismissible overlay instead of
            // a raw error page in the frame with a bogus "live" badge.
            embedMessage = errorMessage || 'Source is unavailable.'
          }
        } catch {
          direct = true
        } finally {
          window.clearTimeout(timeoutId)
        }
      } else {
        // Non-https — always direct, skip pre-check entirely
        direct = true
      }

      if (proxyCheckControllerRef.current !== controller) return
      proxyCheckControllerRef.current = null

      // Set both together — iframe gets correct src on first render, no flash.
      // A pre-check failure with nothing to show keeps the frame parked at
      // about:blank behind the overlay.
      setIsDirect(direct)
      setIframeSrc(
        embedMessage && !direct
          ? 'about:blank'
          : direct
            ? url
            : `/api/proxy?url=${encodeURIComponent(url)}`,
      )
      if (embedMessage) {
        setEmbedIssue(embedMessage)
        setSourceStatus('error')
      }
    },
    [addRecent, repos, settings.customSites],
  )

  const closeFrame = useCallback(() => {
    proxyCheckControllerRef.current?.abort()
    proxyCheckControllerRef.current = null
    setIframeSrc('')
    setFrameUrl('')
    setRawUrl('')
    setIsDirect(false)
    setSourceName('')
    setSourceStatus('idle')
    setEmbedIssue('')
  }, [])

  const handleHome = useCallback(() => {
    closeFrame()
    setActiveTab(null)
  }, [closeFrame])

  const reloadFrame = () => {
    void handleSelect(rawUrl || frameUrl, sourceName, false)
  }

  const handleBookmark = useCallback((source: Source) => {
    toggleBookmark(source)
  }, [toggleBookmark])

  const handleClearRecents = useCallback(async () => {
    await saveSettings({ recents: [] })
  }, [saveSettings])

  const handleOpenDetail = useCallback((source: Source, origin?: DetailOrigin) => {
    setDetail({ source, origin })
  }, [])

  const closeDetail = useCallback(() => setDetail(null), [])

  // Opening embedded from the detail sheet closes the sheet before the frame
  // takes over; the current destination stays underneath for when it closes.
  const handleOpenEmbedded = useCallback(
    (url: string, name: string) => {
      setDetail(null)
      void handleSelect(url, name)
    },
    [handleSelect],
  )

  const handleFrameLoad = useCallback(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    // The about:blank placeholder fires load before the real source does,
    // and a server-detected embed failure must keep its error status.
    if (!iframeSrc || iframeSrc === 'about:blank' || embedIssue) return
    // Cross-origin (direct) and sandboxed (proxied) frames are intentionally
    // unreadable — embed failures are detected server-side instead.
    setSourceStatus('live')
  }, [iframeSrc, embedIssue])

  // Proxied frames run in an opaque origin, so their postMessages arrive with
  // event.origin === "null" — also require the active iframe as the sender.
  useEffect(() => {
    if (!iframeSrc.startsWith('/api/proxy')) return

    const onProxyMessage = (event: MessageEvent) => {
      if (event.origin !== 'null' || event.source !== iframeRef.current?.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object' || data.source !== 'perry-proxy') return
      if (data.type === 'embed-refused') {
        setEmbedIssue('Source refused to work embedded. Use Open in Tab.')
      } else if (data.type === 'connection-failed') {
        setEmbedIssue('Realtime connection was refused by the source. Use Open in Tab.')
      } else {
        return
      }
      setSourceStatus('error')
    }

    window.addEventListener('message', onProxyMessage)
    return () => window.removeEventListener('message', onProxyMessage)
  }, [iframeSrc])

  // Direct frames that hang forever (never fire load) get the overlay after 8s.
  useEffect(() => {
    if (
      !isDirect ||
      !iframeSrc ||
      iframeSrc === 'about:blank' ||
      embedIssue ||
      sourceStatus === 'live'
    ) {
      return
    }
    const timer = window.setTimeout(() => {
      setEmbedIssue('Source refused the connection even when loaded directly. Use Open in Tab.')
      setSourceStatus('error')
    }, 8000)
    return () => window.clearTimeout(timer)
  }, [isDirect, iframeSrc, embedIssue, sourceStatus])

  const dismissIssue = useCallback(() => {
    if (!iframeSrc || iframeSrc === 'about:blank') {
      // Nothing loaded behind the overlay — return to the previous screen.
      closeFrame()
      return
    }
    // Reveal whatever frame is behind it (client-side detection can
    // false-positive; one click restores the view).
    setEmbedIssue('')
    setSourceStatus('live')
  }, [iframeSrc, closeFrame])

  const handleNavigate = useCallback(
    (destination: Destination) => {
      if (destination === 'home') handleHome()
      else setActiveTab(destination)
    },
    [handleHome],
  )

  const handleOpenTab = useCallback((tab: LibraryTab) => {
    setActiveTab(tab)
  }, [])

  // ── My Sites (custom websites) ────────────────────────────────────────────
  const openAddSite = useCallback(() => setSiteEditor({ site: null }), [])
  const openEditSite = useCallback((site: CustomSite) => setSiteEditor({ site }), [])
  const closeSiteEditor = useCallback(() => setSiteEditor(null), [])
  const handleSaveCustomSites = useCallback(
    async (next: CustomSite[]) => {
      await saveSettings({ customSites: next })
    },
    [saveSettings],
  )
  const handleRemoveCustomSite = useCallback(
    async (site: CustomSite) => {
      const current = settings.customSites || []
      await saveSettings({ customSites: current.filter((item) => item.id !== site.id) })
    },
    [saveSettings, settings.customSites],
  )
  const handleOpenMySites = useCallback(() => {
    setSettingsOpen(false)
    setActiveTab('mysites')
  }, [])

  const openSettings = useCallback(() => setSettingsOpen(true), [])
  const closeSettings = useCallback(() => setSettingsOpen(false), [])

  const handleDeleteAccount = useCallback(
    async (password: string) => {
      const result = await deleteAccount(password)
      if (result.ok) setSettingsOpen(false)
      return result
    },
    [deleteAccount],
  )

  const openExternal = useCallback((url: string) => {
    if (isPublicHttpUrl(url) && url !== 'about:blank') {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }, [])

  const allLangs = useMemo(
    () =>
      Array.from(
        new Set(
          [...repos.manga, ...repos.anime, ...repos.alternative]
            .map((s) => s.lang)
            .filter((lang): lang is string => Boolean(lang) && lang.toLowerCase() !== 'all'),
        ),
      ).sort() as string[],
    [repos],
  )

  if (authMode === 'loading') {
    return (
      <div className="app-shell h-dvh fixed inset-0 flex flex-col items-center justify-center gap-4 overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div
            className="aurora-blob absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px]"
            style={{ background: 'rgb(var(--accent-rgb) / 0.24)' }}
          />
        </div>
        <div className="relative flex flex-col items-center gap-4">
          <BrandMark size={64} />
          <p className="flex items-center gap-2 text-[13px] font-medium text-white/50">
            <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            Preparing your shelf
          </p>
        </div>
      </div>
    )
  }

  if (authMode === 'auth') {
    return (
      <AuthScreen
        onGuest={continueAsGuest}
        onLogin={login}
        onRegister={register}
        pendingGuestData={guestDataPending}
      />
    )
  }

  const detailUrl = detail ? getValidSourceUrl(detail.source) || '' : ''
  const detailRecent = detail ? (settings.recents || []).find((entry) => entry.url === detailUrl) : undefined
  const detailSite = detail?.origin === 'mysites'
    ? findCustomSiteByUrl(settings.customSites, detailUrl)
    : undefined

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell h-dvh relative flex flex-col overflow-hidden" data-landscape-header={!frameUrl && landscapeHeader.collapsed ? 'collapsed' : undefined}>
        <Navbar
          onNavigate={handleNavigate}
          frameActive={!!frameUrl}
          onHome={handleHome}
          sourceName={sourceName}
          sourceStatus={sourceStatus}
          frameUrl={frameUrl}
          rawUrl={rawUrl}
          onCloseFrame={closeFrame}
          onReloadFrame={reloadFrame}
          authMode={authMode}
          perryId={perryId}
          avatar={settings.avatar}
          onOpenSettings={openSettings}
          activeKey={activeTab ?? 'home'}
          mobileDock={<MobileTabBar activeKey={activeTab ?? 'home'} onNavigate={handleNavigate} />}
        />

        <main onScrollCapture={landscapeHeader.onScroll} className={`relative flex min-h-0 flex-1 flex-col overflow-hidden${frameUrl ? '' : ' landscape-content'}`}>
          {frameUrl ? (
            <div className="embedded-viewport absolute inset-0 top-[env(safe-area-inset-top)] left-[env(safe-area-inset-left)] right-[env(safe-area-inset-right)] bg-black md:top-0 md:bottom-[env(safe-area-inset-bottom)]">
              <iframe
                key={frameRevision}
                ref={iframeRef}
                src={iframeSrc}
                title={sourceName ? `${sourceName} — embedded source` : 'Embedded source'}
                onLoad={handleFrameLoad}
                aria-busy={sourceStatus === 'loading' || undefined}
                tabIndex={sourceStatus === 'loading' || embedIssue ? -1 : 0}
                className={`block h-full w-full ${sourceStatus === 'loading' || embedIssue ? 'pointer-events-none opacity-0' : ''}`}
                // Proxied frames get an opaque origin (no allow-same-origin) so
                // third-party scripts can never touch app storage or APIs.
                // Direct frames keep same-origin so the target site's own
                // storage keeps working. Only Perry Hub's own controls can
                // open a source in a new tab; neither frame can open popups.
                sandbox={
                  isDirect
                    ? 'allow-scripts allow-same-origin allow-forms'
                    : 'allow-scripts allow-forms'
                }
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
              {sourceStatus === 'loading' && (
                <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center">
                  <LoaderCircle aria-hidden="true" className="h-7 w-7 text-accent motion-safe:animate-spin" />
                  <p className="max-w-full break-words text-sm font-medium text-white/75">Opening {sourceName || 'source'}…</p>
                </div>
              )}
              {embedIssue ? (
                <div className="absolute inset-0 grid place-items-center-safe overflow-y-auto p-4">
                  <div
                    role="alert"
                    className="glass-panel animate-rise w-full max-w-md rounded-[28px] p-6 shadow-tv-lg"
                  >
                    <p className="flex items-center gap-2 text-[12px] font-semibold text-[#FF9F0A]">
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FF9F0A]" />
                      Embed blocked
                    </p>
                    <h2 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
                      Embedded view unavailable
                    </h2>
                    <p className="mt-2.5 text-[13.5px] leading-relaxed text-white/60">{embedIssue}</p>
                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const urlToOpen = isPublicHttpUrl(rawUrl) ? rawUrl : frameUrl
                          openExternal(urlToOpen)
                        }}
                        className="btn-primary press flex-1 px-5 text-[14px]"
                      >
                        Open in Tab
                      </button>
                      <button
                        type="button"
                        onClick={reloadFrame}
                        className="btn-glass press px-5 text-[14px]"
                      >
                        Try again
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={iframeSrc === 'about:blank' ? closeFrame : dismissIssue}
                      className="press-sm mt-3 min-h-[44px] w-full text-[13px] font-medium text-white/45 hover:text-white"
                    >
                      {iframeSrc === 'about:blank' ? 'Close viewer' : 'Show page anyway'}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {activeTab ? (
                <LibraryScreen
                  key={activeTab}
                  tab={activeTab}
                  repos={repos}
                  loading={loading}
                  settings={settings}
                  onSave={saveSettings}
                  onOpenDetail={handleOpenDetail}
                  onBookmark={handleBookmark}
                  isBookmarked={isBookmarked}
                  onRefresh={refresh}
                  onAddSite={openAddSite}
                  authMode={authMode}
                  perryId={perryId}
                  uid={user?.uid || ''}
                />
              ) : (
                <HomeScreen
                  onOpenTab={handleOpenTab}
                  mangaSources={repos.manga}
                  animeSources={repos.anime}
                  altSources={repos.alternative}
                  onSelect={handleSelect}
                  onOpenDetail={handleOpenDetail}
                  recents={settings.recents || []}
                  bookmarks={settings.bookmarks || []}
                  customSites={settings.customSites || []}
                  showNSFW={settings.showNSFW}
                  loading={loading}
                  onRefresh={refresh}
                  cloudStatus={status}
                  perryId={perryId}
                  authMode={authMode}
                  onSignIn={logout}
                  onClearRecents={handleClearRecents}
                />
              )}
            </>
          )}
        </main>

        <SettingsPanel
          open={settingsOpen}
          onClose={closeSettings}
          settings={settings}
          onSave={saveSettings}
          langs={allLangs}
          uid={user?.uid || ''}
          status={status}
          perryId={perryId}
          authMode={authMode}
          onLogout={logout}
          onDeleteAccount={handleDeleteAccount}
          onChangePassword={changePassword}
          onCacheCleared={refresh}
          onOpenMySites={handleOpenMySites}
        />

        <SourceDetailSheet
          source={detail?.source || null}
          origin={detail?.origin}
          preferExternal={!!settings.preferExternal}
          recentNote={detailRecent?.note}
          onSaveRecentNote={updateRecentNote}
          onClose={closeDetail}
          onOpenEmbedded={handleOpenEmbedded}
          onBookmark={handleBookmark}
          isBookmarked={isBookmarked}
          savedSite={detailSite}
          onEditSite={openEditSite}
          onRemoveSite={(site) => void handleRemoveCustomSite(site)}
        />

        {siteEditor && (
          <CustomSiteDialog
            key={siteEditor.site?.id || 'new-site'}
            site={siteEditor.site}
            existing={settings.customSites || []}
            onClose={closeSiteEditor}
            onSave={async (next) => {
              await handleSaveCustomSites(next)
              closeSiteEditor()
            }}
          />
        )}
      </div>
    </MotionConfig>
  )
}
