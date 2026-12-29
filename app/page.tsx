'use client'
import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import { MotionConfig } from 'framer-motion'
import Navbar from '@/components/Navbar'
import HomeScreen from '@/components/HomeScreen'
import MobileTabBar from '@/components/MobileTabBar'
import AuthScreen from '@/components/AuthScreen'
import SourceDetailSheet, { type DetailOrigin } from '@/components/SourceDetailSheet'
import CustomSiteDialog from '@/components/CustomSiteDialog'
import { useFirebase } from '@/hooks/useFirebase'
import { useRepos } from '@/hooks/useRepos'
import { CustomSite, Source, VAULT_TABS, VaultTab } from '@/lib/types'
import { DEAD_CODES, DIRECT_FALLBACK_CODES } from '@/lib/proxy-codes'
import { getValidSourceUrl } from '@/lib/source-utils'
import { customSiteToSource, findCustomSiteByUrl } from '@/lib/custom-sites'
import { isPublicHttpUrl } from '@/lib/net'
import { themeColorFor } from '@/lib/pwa'

// Heavy, always-mounted overlays are split out of the initial bundle.
const VaultModal = dynamic(() => import('@/components/VaultModal'))
const SettingsPanel = dynamic(() => import('@/components/SettingsPanel'))

const EMBED_UNSUPPORTED_CODE = 'UPSTREAM_EMBED_UNSUPPORTED'
// The proxy pre-check is silent; never let a hung probe stall opening a source
// on a slow cellular connection — fall back to a direct frame after this.
const PRECHECK_TIMEOUT_MS = 8_000

type SourceStatus = 'idle' | 'loading' | 'live' | 'error'

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

function dnsQuery(dnsProvider: string): string {
  return dnsProvider && dnsProvider !== 'none'
    ? `&dns=${encodeURIComponent(dnsProvider)}`
    : ''
}

export default function Home() {
  const {
    user, settings, saveSettings, status,
    authMode, perryId, guestDataPending,
    register, login, continueAsGuest, logout, deleteAccount, changePassword,
    toggleBookmark, isBookmarked, addRecent, updateRecentNote,
  } = useFirebase()
  const { repos, loading, refresh } = useRepos()

  const [vaultOpen, setVaultOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [vaultInitialTab, setVaultInitialTab] = useState<VaultTab>('manga')
  const pendingShortcutRef = useRef<VaultTab | null>(null)
  const [detail, setDetail] = useState<{ source: Source; origin?: DetailOrigin } | null>(null)
  /** My Sites add/edit dialog; `site: null` means adding a new site. */
  const [siteEditor, setSiteEditor] = useState<{ site: CustomSite | null } | null>(null)
  // iframeSrc is the fully-resolved URL set only after proxy/direct decision is made
  const [iframeSrc, setIframeSrc] = useState('')
  const [frameUrl, setFrameUrl] = useState('')
  const [rawUrl, setRawUrl] = useState('')
  const [isDirect, setIsDirect] = useState(false)
  const [sourceName, setSourceName] = useState('')
  const [sourceStatus, setSourceStatus] = useState<SourceStatus>('idle')
  const [embedIssue, setEmbedIssue] = useState('')
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const proxyCheckControllerRef = useRef<AbortController | null>(null)

  // Theme: CSS variables are read from <html> so portaled surfaces (detail
  // sheet, pickers, IPTV player) inherit the accent and AMOLED background.
  useEffect(() => {
    const root = document.documentElement
    root.dataset.accent = settings.accent || 'teal'
    if (settings.amoled) root.dataset.amoled = 'true'
    else delete root.dataset.amoled

    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta) themeMeta.setAttribute('content', themeColorFor(settings))
  }, [settings])

  // Home Screen shortcuts (`/?open=iptv` etc.) — remember the requested tab
  // and open the Vault once the user is signed in. The URL parameter is only
  // stripped once the shortcut is actually handled, so a reload on the
  // sign-in screen keeps the shortcut alive.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const open = params.get('open')
    if (!open || !(VAULT_TABS as readonly string[]).includes(open)) return
    pendingShortcutRef.current = open as VaultTab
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
    setVaultInitialTab(tab)
    setVaultOpen(true)
  }, [authMode])

  const handleSelect = useCallback(
    async (url: string, name: string) => {
      if (!isPublicHttpUrl(url)) return

      // Cancel any ongoing proxy check
      proxyCheckControllerRef.current?.abort()

      // Reset — keep iframe hidden on about:blank while we decide proxy vs direct
      setRawUrl(url)
      setFrameUrl(url)
      setIframeSrc('about:blank')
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
      addRecent({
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
        const controller = new AbortController()
        proxyCheckControllerRef.current = controller
        const timeoutId = window.setTimeout(() => controller.abort(), PRECHECK_TIMEOUT_MS)
        try {
          let errorCode = ''
          let errorMessage = ''
          try {
            const res = await fetch(
              `/api/proxy?url=${encodeURIComponent(url)}${dnsQuery(settings.dnsProvider)}`,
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
          proxyCheckControllerRef.current = null
        }
      } else {
        // Non-https — always direct, skip pre-check entirely
        direct = true
      }

      // Set both together — iframe gets correct src on first render, no flash.
      // A pre-check failure with nothing to show keeps the frame parked at
      // about:blank behind the overlay.
      setIsDirect(direct)
      setIframeSrc(
        embedMessage && !direct
          ? 'about:blank'
          : direct
            ? url
            : `/api/proxy?url=${encodeURIComponent(url)}${dnsQuery(settings.dnsProvider)}`,
      )
      if (embedMessage) {
        setEmbedIssue(embedMessage)
        setSourceStatus('error')
      }
    },
    [addRecent, repos, settings.dnsProvider, settings.customSites],
  )

  const handleHome = useCallback(() => {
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

  // Opening embedded from the detail sheet (which may sit above the Vault)
  // closes both overlays before the frame takes over.
  const handleOpenEmbedded = useCallback(
    (url: string, name: string) => {
      setVaultOpen(false)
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
  // event.origin === "null" — validate message shape only, only while a
  // proxied frame is loaded, and never render message content.
  useEffect(() => {
    if (!iframeSrc.startsWith('/api/proxy')) return

    const onProxyMessage = (event: MessageEvent) => {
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
      // Nothing loaded behind the overlay — return to the home screen.
      handleHome()
      return
    }
    // Reveal whatever frame is behind it (client-side detection can
    // false-positive; one click restores the view).
    setEmbedIssue('')
    setSourceStatus('live')
  }, [iframeSrc, handleHome])

  const handleOpenVaultTab = useCallback((tab: VaultTab) => {
    setVaultInitialTab(tab)
    setVaultOpen(true)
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
    setVaultInitialTab('mysites')
    setVaultOpen(true)
  }, [])

  const openVault = useCallback(() => setVaultOpen(true), [])
  const closeVault = useCallback(() => setVaultOpen(false), [])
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
      <div className="app-shell h-dvh fixed inset-0 flex flex-col items-center justify-center gap-3">
        <div
          className="text-[30px] leading-none tracking-[0.2em] text-white"
          style={{ fontFamily: display }}
        >
          PERRY <span className="text-accent">HUB</span>
        </div>
        <div
          className="flex items-center gap-2 text-[9.5px] uppercase tracking-[0.22em] text-white/40"
          style={{ fontFamily: mono }}
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
          Preparing your shelf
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
      <div className="app-shell h-dvh flex flex-col overflow-hidden">
        <Navbar
          onOpenVault={openVault}
          onOpenVaultTab={handleOpenVaultTab}
          frameActive={!!frameUrl}
          onHome={handleHome}
          sourceName={sourceName}
          sourceStatus={sourceStatus}
          frameUrl={frameUrl}
          rawUrl={rawUrl}
          authMode={authMode}
          perryId={perryId}
          onOpenSettings={openSettings}
        />

        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {frameUrl ? (
            <div className="absolute inset-0">
              <iframe
                ref={iframeRef}
                src={iframeSrc}
                title={sourceName ? `${sourceName} — embedded source` : 'Embedded source'}
                onLoad={handleFrameLoad}
                className={`w-full h-full ${embedIssue || iframeSrc === 'about:blank' ? 'pointer-events-none opacity-0' : ''}`}
                // Proxied frames get an opaque origin (no allow-same-origin) so
                // third-party scripts can never touch app storage or APIs.
                // Direct frames keep same-origin so the target site's own
                // storage keeps working.
                sandbox={
                  isDirect
                    ? 'allow-scripts allow-same-origin allow-forms allow-popups'
                    : 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox'
                }
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
              {embedIssue ? (
                <div className="absolute inset-0 grid place-items-center p-5">
                  <div
                    role="alert"
                    className="card animate-rise w-full max-w-md rounded-[24px] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
                    style={{ background: 'var(--surface)' }}
                  >
                    <p
                      className="text-[9.5px] uppercase tracking-[0.2em] text-[#fb923c]"
                      style={{ fontFamily: mono }}
                    >
                      Embed blocked
                    </p>
                    <h2
                      className="mt-2 text-[30px] leading-[0.95] tracking-[0.05em] text-white"
                      style={{ fontFamily: display }}
                    >
                      EMBEDDED VIEW UNAVAILABLE
                    </h2>
                    <p className="mt-3 text-[13px] leading-relaxed text-white/60">{embedIssue}</p>
                    <div className="mt-5 flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const urlToOpen = isPublicHttpUrl(rawUrl) ? rawUrl : frameUrl
                          openExternal(urlToOpen)
                        }}
                        className="press min-h-[48px] flex-1 rounded-2xl bg-accent px-4 text-[13.5px] font-semibold text-accent-ink"
                      >
                        Open in Tab
                      </button>
                      <button
                        type="button"
                        onClick={dismissIssue}
                        className="press min-h-[48px] rounded-2xl border border-white/[0.1] bg-white/[0.04] px-4 text-[13.5px] font-medium text-white/75"
                      >
                        Dismiss
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleHome}
                      className="press-sm mt-3 min-h-[44px] w-full rounded-xl text-[10px] uppercase tracking-[0.14em] text-white/45 hover:text-white"
                      style={{ fontFamily: mono }}
                    >
                      Back to home
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <HomeScreen
                onOpenVault={openVault}
                onOpenVaultTab={handleOpenVaultTab}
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
              {/* Bottom navigation — hidden while a source is embedded */}
              <MobileTabBar onHome={handleHome} onOpenVaultTab={handleOpenVaultTab} />
            </>
          )}
        </main>

        <VaultModal
          open={vaultOpen}
          onClose={closeVault}
          initialTab={vaultInitialTab}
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
