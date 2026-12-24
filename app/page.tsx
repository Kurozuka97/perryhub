'use client'
import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import { MotionConfig } from 'framer-motion'
import Navbar from '@/components/Navbar'
import HomeScreen from '@/components/HomeScreen'
import MobileTabBar from '@/components/MobileTabBar'
import AuthScreen from '@/components/AuthScreen'
import { useFirebase } from '@/hooks/useFirebase'
import { useRepos } from '@/hooks/useRepos'
import { Source, VaultTab } from '@/lib/types'
import { DEAD_CODES, DIRECT_FALLBACK_CODES } from '@/lib/proxy-codes'
import { getValidSourceUrl } from '@/lib/source-utils'
import { isPublicHttpUrl } from '@/lib/net'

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
    authMode, perryId,
    register, login, continueAsGuest, logout,
    toggleBookmark, isBookmarked, addRecent,
  } = useFirebase()
  const { repos, loading } = useRepos()

  const [vaultOpen, setVaultOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [vaultInitialTab, setVaultInitialTab] = useState<VaultTab>('manga')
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

      // Add to recents (fire-and-forget)
      const allSources = [...repos.manga, ...repos.anime, ...repos.alternative]
      const matched = allSources.find((s) => getValidSourceUrl(s) === url)
      addRecent({
        url,
        name,
        lang: matched?.lang || '',
        nsfw: matched?.nsfw || 0,
        pkg: matched?.pkg,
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
    [addRecent, repos, settings.dnsProvider],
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

  const openVault = useCallback(() => setVaultOpen(true), [])
  const closeVault = useCallback(() => setVaultOpen(false), [])
  const openSettings = useCallback(() => setSettingsOpen(true), [])
  const closeSettings = useCallback(() => setSettingsOpen(false), [])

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
            .filter(Boolean),
        ),
      ).sort() as string[],
    [repos],
  )

  if (authMode === 'loading') {
    return (
      <div className="h-dvh fixed inset-0 flex items-center justify-center" style={{ background: '#060d0e' }}>
        <div style={{ fontFamily: display, fontSize: 24, letterSpacing: 4, color: '#4a9090' }}>
          PERRY HUB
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
      />
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-dvh flex flex-col overflow-hidden">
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

        <main className="flex-1 overflow-hidden relative">
          {frameUrl ? (
            <>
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
                <div className="absolute inset-0 grid place-items-center p-6">
                  <div
                    role="alert"
                    className="w-full max-w-xl rounded-xl p-6"
                    style={{
                      background: 'rgba(10, 26, 27, 0.96)',
                      border: '1px solid rgba(0,201,201,0.18)',
                      boxShadow: '0 24px 80px rgba(0,0,0,0.45)',
                    }}
                  >
                    <h2
                      className="mb-3"
                      style={{ fontFamily: display, fontSize: 30, letterSpacing: 2, color: '#e8f5f5' }}
                    >
                      Embedded View Unavailable
                    </h2>
                    <p className="mb-5" style={{ color: 'rgba(232,245,245,0.78)', lineHeight: 1.6 }}>
                      {embedIssue}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const urlToOpen = isPublicHttpUrl(rawUrl) ? rawUrl : frameUrl
                          openExternal(urlToOpen)
                        }}
                        className="min-h-[44px] px-4 py-2 rounded transition-colors hover:bg-[rgba(0,201,201,0.2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                        style={{
                          background: 'rgba(0,201,201,0.12)',
                          border: '1px solid rgba(0,201,201,0.28)',
                          color: '#00c9c9',
                          fontFamily: mono,
                          fontSize: 11,
                          letterSpacing: 1,
                          textTransform: 'uppercase',
                        }}
                      >
                        Open in Tab
                      </button>
                      <button
                        type="button"
                        onClick={dismissIssue}
                        className="min-h-[44px] px-4 py-2 rounded transition-colors hover:bg-[rgba(232,245,245,0.08)] hover:text-[rgba(232,245,245,0.9)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                        style={{
                          background: 'transparent',
                          border: '1px solid rgba(255,255,255,0.12)',
                          color: 'rgba(232,245,245,0.6)',
                          fontFamily: mono,
                          fontSize: 11,
                          letterSpacing: 1,
                          textTransform: 'uppercase',
                        }}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <HomeScreen
                onOpenVault={openVault}
                mangaSources={repos.manga}
                onOpenVaultTab={handleOpenVaultTab}
                animeSources={repos.anime}
                altSources={repos.alternative}
                onSelect={handleSelect}
                recents={settings.recents || []}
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
          onSelect={handleSelect}
          onBookmark={handleBookmark}
          isBookmarked={isBookmarked}
          uid={user?.uid || ''}
          status={status}
          perryId={perryId}
          authMode={authMode}
          onLogout={logout}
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
        />
      </div>
    </MotionConfig>
  )
}
