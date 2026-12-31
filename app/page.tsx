'use client'
import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import { MotionConfig } from 'framer-motion'
import Navbar from '@/components/Navbar'
import HomeScreen from '@/components/HomeScreen'
import MobileTabBar from '@/components/MobileTabBar'
import AuthScreen from '@/components/AuthScreen'
import BrandMark from '@/components/BrandMark'
import EmbedToolbar from '@/components/EmbedToolbar'
import SourceIcon from '@/components/SourceIcon'
import SourceDetailSheet, { type DetailOrigin } from '@/components/SourceDetailSheet'
import CustomSiteDialog from '@/components/CustomSiteDialog'
import { useFirebase } from '@/hooks/useFirebase'
import { useRepos } from '@/hooks/useRepos'
import { CustomSite, Destination, LibraryTab, LIBRARY_TABS, Source } from '@/lib/types'
import { applyAccent } from '@/lib/accent'
import { DEAD_CODES, DIRECT_FALLBACK_CODES } from '@/lib/proxy-codes'
import { getValidSourceUrl } from '@/lib/source-utils'
import { customSiteToSource, findCustomSiteByUrl } from '@/lib/custom-sites'
import { isPublicHttpUrl } from '@/lib/net'
import { themeColorFor } from '@/lib/pwa'
import {
  buildEmbedDeepLink,
  buildProxyFrameUrl,
  embedMemory,
  getLastEmbedUrl,
  hostOfUrl,
  isHostMarkedExternal,
  normalizeEmbedExternalHosts,
  normalizeHost,
  parseEmbedDeepLink,
  rememberEmbedUrl,
  removeEmbedParamsFromHref,
  sanitizeEmbedName,
} from '@/lib/embed-session'

// Heavy, lazily-mounted screens and overlays are split out of the initial bundle.
const LibraryScreen = dynamic(() => import('@/components/LibraryScreen'))
const SettingsPanel = dynamic(() => import('@/components/SettingsPanel'))

const EMBED_UNSUPPORTED_CODE = 'UPSTREAM_EMBED_UNSUPPORTED'
// The proxy pre-check is silent; never let a hung probe stall opening a source
// on a slow cellular connection — fall back to a direct frame after this.
const PRECHECK_TIMEOUT_MS = 8_000

type SourceStatus = 'idle' | 'loading' | 'live' | 'error'

interface OpenEmbedOptions {
  /** How to record the embedded page in the browser history. */
  history?: 'push' | 'replace' | 'none'
  /** Ignore the site's "always open in a new tab" preference. */
  forceEmbed?: boolean
  /** Drop cached decisions/failures and probe again. */
  forceRetry?: boolean
  /** Resume the last proxied page for the host when available. */
  resume?: boolean
  /** Skip updating the recent list (retries / history traversal). */
  skipRecent?: boolean
}

function embedLocationLabel(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    const path = url.pathname === '/' ? '' : url.pathname
    return `${url.host}${path}${url.search}`
  } catch {
    return rawUrl
  }
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy copy path
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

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
  const [frameUrl, setFrameUrl] = useState('')
  const [rawUrl, setRawUrl] = useState('')
  const [isDirect, setIsDirect] = useState(false)
  const [sourceName, setSourceName] = useState('')
  const [sourceStatus, setSourceStatus] = useState<SourceStatus>('idle')
  const [embedIssue, setEmbedIssue] = useState('')
  const [embedErrorCode, setEmbedErrorCode] = useState('')
  const [frameSource, setFrameSource] = useState<Source | null>(null)
  const [frameTitle, setFrameTitle] = useState('')
  const [embedNav, setEmbedNav] = useState<{ stack: string[]; index: number }>({ stack: [], index: 0 })
  const [reloadKey, setReloadKey] = useState(0)
  const [shared, setShared] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const proxyCheckControllerRef = useRef<AbortController | null>(null)
  const openTokenRef = useRef(0)
  const embedActiveRef = useRef(false)
  const pendingEmbedRef = useRef<{ url: string; name: string } | null>(null)
  const openEmbedRef = useRef<
    (url: string, name: string, options?: OpenEmbedOptions) => Promise<void>
  >(async () => {})
  const shareTimerRef = useRef<number | null>(null)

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

  /** Keeps the address bar / deep link in sync with the embedded page. */
  const replaceEmbedEntry = useCallback((url: string, name: string) => {
    try {
      const state = window.history.state as {
        perryEmbed?: { url?: string; name?: string; pushed?: boolean }
      } | null
      if (!state?.perryEmbed) return
      const href = buildEmbedDeepLink(window.location.href, url, name)
      window.history.replaceState(
        { ...state, perryEmbed: { ...state.perryEmbed, url, name } },
        '',
        href,
      )
    } catch {
      // history unavailable — the embedded view still works
    }
  }, [])

  // Deep links (`/?embed=<url>&name=<name>`) — wait for auth so a shortcut
  // opened from a script or the PWA reload keeps working through sign-in.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const parsed = parseEmbedDeepLink(window.location.search)
    if (parsed && isPublicHttpUrl(parsed.url)) pendingEmbedRef.current = parsed
  }, [])

  useEffect(() => {
    if (!pendingEmbedRef.current) return
    if (authMode !== 'guest' && authMode !== 'user') return
    const pending = pendingEmbedRef.current
    pendingEmbedRef.current = null
    const name = pending.name || hostOfUrl(pending.url)
    try {
      window.history.replaceState(
        { perryEmbed: { url: pending.url, name, pushed: false } },
        '',
        window.location.href,
      )
    } catch {
      // history unavailable — keep going in-place
    }
    void openEmbedRef.current(pending.url, name, {
      history: 'none',
      forceEmbed: true,
      resume: false,
    })
  }, [authMode])

  const openEmbed = useCallback(
    async (url: string, name: string, options: OpenEmbedOptions = {}) => {
      if (!isPublicHttpUrl(url)) return
      const {
        history: historyMode = 'push',
        forceEmbed = false,
        forceRetry = false,
        resume = true,
        skipRecent = false,
      } = options

      const host = hostOfUrl(url)
      const displayName = sanitizeEmbedName(name) || host || url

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
      if (!skipRecent) {
        addRecent({
          url,
          name,
          lang: matched?.lang || '',
          nsfw: matched?.nsfw || 0,
          ...(matched?.pkg ? { pkg: matched.pkg } : {}),
          ...(matched?.iconUrl ? { iconUrl: matched.iconUrl } : {}),
          ...(matched?.emoji ? { emoji: matched.emoji } : {}),
        }).catch(() => {})
      }

      // Per-site "always open in a new tab" preference. Explicit embedded
      // opens from the detail sheet pass forceEmbed and skip this.
      if (!forceEmbed && isHostMarkedExternal(settings.embedExternalHosts, host)) {
        window.open(url, '_blank', 'noopener,noreferrer')
        return
      }

      if (historyMode === 'push' || historyMode === 'replace') {
        const state = {
          perryEmbed: { url, name: displayName, pushed: historyMode === 'push' },
        }
        try {
          const href = buildEmbedDeepLink(window.location.href, url, displayName)
          if (historyMode === 'push') window.history.pushState(state, '', href)
          else window.history.replaceState(state, '', href)
        } catch {
          // history unavailable — the embed itself still works
        }
      }

      // Cancel/supersede any earlier open attempt.
      openTokenRef.current += 1
      const token = openTokenRef.current
      proxyCheckControllerRef.current?.abort()
      proxyCheckControllerRef.current = null
      embedActiveRef.current = true

      // Reset — keep the iframe hidden on about:blank while deciding proxy vs direct.
      setRawUrl(url)
      setFrameUrl(url)
      setIframeSrc('about:blank')
      setIsDirect(false)
      setSourceName(displayName)
      setSourceStatus('loading')
      setEmbedIssue('')
      setEmbedErrorCode('')
      setFrameTitle('')
      setFrameSource(matched || { name: displayName, baseUrl: url, lang: '', nsfw: 0 })
      setEmbedNav({ stack: [url], index: 0 })
      setReloadKey((key) => key + 1)

      if (forceRetry && host) embedMemory.clearHost(host)

      // Known failures skip the probe/timeout (the overlay offers Try again,
      // which clears this cache and retries fresh).
      const cachedFailure = host ? embedMemory.getFailure(host) : null
      if (cachedFailure) {
        setSourceStatus('error')
        setEmbedIssue(cachedFailure)
        setEmbedErrorCode('EMBED_BLOCKED')
        return
      }

      // Decide proxy vs direct — fully resolve before touching the iframe.
      let direct = false
      let embedMessage = ''
      let errorCodeOut = ''
      const isHttps = url.startsWith('https:')
      const cachedDecision = host ? embedMemory.getDecision(host) : null

      if (isHttps) {
        if (cachedDecision) {
          direct = cachedDecision.direct
        } else {
          // Silent proxy pre-check — only reads headers, never shows anything to the user.
          const controller = new AbortController()
          proxyCheckControllerRef.current = controller
          const timeoutId = window.setTimeout(() => controller.abort(), PRECHECK_TIMEOUT_MS)
          try {
            let errorCode = ''
            let errorMessage = ''
            try {
              const res = await fetch(buildProxyFrameUrl(url), { signal: controller.signal })
              errorCode = res.headers.get('x-proxy-error-code') || ''
              errorMessage = decodeURIComponent(res.headers.get('x-proxy-error-message') || '')
              controller.abort()
            } catch (err: unknown) {
              if (!(err instanceof DOMException && err.name === 'AbortError')) throw err
            }
            if (token !== openTokenRef.current) return

            if (errorCode === EMBED_UNSUPPORTED_CODE) {
              embedMessage = errorMessage || 'Source refused to be embedded.'
              errorCodeOut = errorCode
            } else if (DIRECT_FALLBACK_CODES.has(errorCode)) {
              direct = true
              if (host) embedMemory.setDecision(host, true)
            } else if (errorCode && DEAD_CODES.has(errorCode)) {
              // Genuinely unreachable — show the dismissible overlay instead of
              // a raw error page in the frame with a bogus "live" badge.
              embedMessage = errorMessage || 'Source is unavailable.'
              errorCodeOut = errorCode
            } else if (host) {
              embedMemory.setDecision(host, false)
            }
          } catch {
            if (token !== openTokenRef.current) return
            direct = true
            if (host) embedMemory.setDecision(host, true)
          } finally {
            window.clearTimeout(timeoutId)
            if (proxyCheckControllerRef.current === controller) {
              proxyCheckControllerRef.current = null
            }
          }
        }
      } else {
        // Non-https — always direct, skip pre-check entirely.
        direct = true
      }
      if (token !== openTokenRef.current) return

      if (embedMessage && !direct) {
        if (host) embedMemory.setFailure(host, embedMessage)
        setIsDirect(false)
        setIframeSrc('about:blank')
        setEmbedIssue(embedMessage)
        setEmbedErrorCode(errorCodeOut || EMBED_UNSUPPORTED_CODE)
        setSourceStatus('error')
        return
      }

      // Proxied opens resume the last page visited on that host when available.
      const resumedUrl = !direct && resume ? getLastEmbedUrl(url) : null
      const targetUrl = resumedUrl || url
      setIsDirect(direct)
      setEmbedNav({ stack: [targetUrl], index: 0 })
      if (resumedUrl) {
        setRawUrl(resumedUrl)
        setFrameUrl(resumedUrl)
        replaceEmbedEntry(resumedUrl, displayName)
      }
      setIframeSrc(direct ? url : buildProxyFrameUrl(targetUrl))
    },
    [
      addRecent,
      repos,
      settings.customSites,
      settings.embedExternalHosts,
      replaceEmbedEntry,
    ],
  )

  useEffect(() => {
    openEmbedRef.current = openEmbed
  }, [openEmbed])

  const clearFrameState = useCallback(() => {
    openTokenRef.current += 1
    proxyCheckControllerRef.current?.abort()
    proxyCheckControllerRef.current = null
    embedActiveRef.current = false
    setIframeSrc('')
    setFrameUrl('')
    setRawUrl('')
    setIsDirect(false)
    setSourceName('')
    setSourceStatus('idle')
    setEmbedIssue('')
    setEmbedErrorCode('')
    setFrameSource(null)
    setFrameTitle('')
    setEmbedNav({ stack: [], index: 0 })
    setShared(false)
    if (shareTimerRef.current) {
      window.clearTimeout(shareTimerRef.current)
      shareTimerRef.current = null
    }
  }, [])

  const handleSelect = useCallback(
    (url: string, name: string) => {
      void openEmbed(url, name, { history: 'push' })
    },
    [openEmbed],
  )

  const handleHome = useCallback(() => {
    const wasEmbedActive = embedActiveRef.current
    clearFrameState()
    setActiveTab(null)
    if (!wasEmbedActive) return
    const state = window.history.state as { perryEmbed?: { pushed?: boolean } } | null
    if (state?.perryEmbed?.pushed) {
      try {
        window.history.back()
      } catch {
        // ignore
      }
    } else if (state?.perryEmbed) {
      try {
        window.history.replaceState(null, '', removeEmbedParamsFromHref(window.location.href))
      } catch {
        // ignore
      }
    }
  }, [clearFrameState])

  // Browser/Android back (and forward) while a source is embedded.
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const state = event.state as { perryEmbed?: { url?: string; name?: string } } | null
      const target = state?.perryEmbed
      if (target && typeof target.url === 'string' && isPublicHttpUrl(target.url)) {
        const name = sanitizeEmbedName(target.name) || hostOfUrl(target.url) || target.url
        void openEmbedRef.current(target.url, name, {
          history: 'none',
          forceEmbed: true,
          forceRetry: false,
          resume: false,
          skipRecent: true,
        })
        return
      }
      if (embedActiveRef.current) {
        clearFrameState()
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [clearFrameState])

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
      void openEmbed(url, name, { history: 'push', forceEmbed: true })
    },
    [openEmbed],
  )

  const handleSetExternalHost = useCallback(
    async (host: string, external: boolean) => {
      const current = settings.embedExternalHosts || []
      const key = normalizeHost(host)
      const next = external
        ? normalizeEmbedExternalHosts([...current, key]) || []
        : current.filter((item) => normalizeHost(item) !== key)
      await saveSettings({ embedExternalHosts: next })
    },
    [saveSettings, settings.embedExternalHosts],
  )

  const handleFrameLoad = useCallback(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    // The about:blank placeholder fires load before the real source does,
    // and a server-detected embed failure must keep its error status.
    if (!iframeSrc || iframeSrc === 'about:blank' || embedIssue) return
    // Cross-origin (direct) and sandboxed (proxied) frames are intentionally
    // unreadable — embed failures are detected server-side instead.
    if (frameUrl && isPublicHttpUrl(frameUrl)) rememberEmbedUrl(frameUrl)
    setSourceStatus('live')
  }, [iframeSrc, embedIssue, frameUrl])

  // Proxied frames run in an opaque origin, so their postMessages arrive with
  // event.origin === "null" — also require the active iframe as the sender.
  useEffect(() => {
    if (!iframeSrc.startsWith('/api/proxy')) return

    const onProxyMessage = (event: MessageEvent) => {
      if (event.origin !== 'null' || event.source !== iframeRef.current?.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object' || data.source !== 'perry-proxy') return

      const messageUrl =
        typeof data.url === 'string' && isPublicHttpUrl(data.url) ? data.url : ''

      if (data.type === 'navigated' && messageUrl) {
        const replace = !!data.replace
        const traverse = !!data.traverse
        setRawUrl(messageUrl)
        setFrameUrl(messageUrl)
        setEmbedNav((prev) => {
          if (traverse) {
            const index = prev.stack.indexOf(messageUrl)
            if (index >= 0) return { ...prev, index }
            const stack = prev.stack.slice()
            stack[prev.index] = messageUrl
            return { ...prev, stack }
          }
          if (prev.stack[prev.index] === messageUrl) return prev
          if (replace) {
            const stack = prev.stack.slice(0, prev.index + 1)
            stack[prev.index] = messageUrl
            return { ...prev, stack }
          }
          // Cross-document Back/Forward reloads report the target page as a
          // fresh navigation — move the existing stack index instead of duplicating it.
          const existing = prev.stack.indexOf(messageUrl)
          if (existing >= 0) return { ...prev, index: existing }
          const stack = [...prev.stack.slice(0, prev.index + 1), messageUrl].slice(-100)
          return { stack, index: stack.length - 1 }
        })
        rememberEmbedUrl(messageUrl)
        replaceEmbedEntry(messageUrl, sourceName)
        return
      }

      if (data.type === 'title' && typeof data.title === 'string') {
        setFrameTitle(data.title)
        return
      }

      if (data.type === 'embed-refused' || data.type === 'connection-failed') {
        const issueUrl = messageUrl || frameUrl || rawUrl
        const issue =
          data.type === 'embed-refused'
            ? 'Source refused to work embedded. Use Open in Tab.'
            : 'Realtime connection was refused by the source. Use Open in Tab.'
        if (messageUrl) {
          setRawUrl(messageUrl)
          setFrameUrl(messageUrl)
          replaceEmbedEntry(messageUrl, sourceName)
        }
        const host = hostOfUrl(issueUrl)
        if (host) embedMemory.setFailure(host, issue)
        setEmbedIssue(issue)
        setEmbedErrorCode(
          data.type === 'embed-refused' ? 'EMBED_REFUSED' : 'CONNECTION_FAILED',
        )
        setSourceStatus('error')
      }
    }

    window.addEventListener('message', onProxyMessage)
    return () => window.removeEventListener('message', onProxyMessage)
  }, [iframeSrc, frameUrl, rawUrl, sourceName, replaceEmbedEntry])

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
      const issue =
        'Source refused the connection even when loaded directly. Use Open in Tab.'
      const host = hostOfUrl(rawUrl || frameUrl)
      if (host) embedMemory.setFailure(host, issue)
      setEmbedIssue(issue)
      setEmbedErrorCode('DIRECT_TIMEOUT')
      setSourceStatus('error')
    }, 8000)
    return () => window.clearTimeout(timer)
  }, [isDirect, iframeSrc, embedIssue, sourceStatus, rawUrl, frameUrl])

  // Clear the "link copied" tick if the embed closes mid-feedback.
  useEffect(() => {
    return () => {
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current)
    }
  }, [])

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

  /** Clears cached failure/decision state and probes the source again. */
  const retryEmbed = useCallback(() => {
    const target = isPublicHttpUrl(rawUrl) ? rawUrl : frameUrl
    if (!target) return
    const host = hostOfUrl(target)
    if (host) embedMemory.clearHost(host)
    void openEmbedRef.current(target, sourceName, {
      history: 'none',
      forceEmbed: true,
      forceRetry: true,
      resume: false,
      skipRecent: true,
    })
  }, [rawUrl, frameUrl, sourceName])

  const handleAlwaysExternal = useCallback(() => {
    const target = isPublicHttpUrl(rawUrl) ? rawUrl : frameUrl
    const host = hostOfUrl(target)
    // Open synchronously so the popup blocker still sees a user gesture.
    openExternal(target)
    if (host) {
      const next = normalizeEmbedExternalHosts([...(settings.embedExternalHosts || []), host]) || []
      embedMemory.clearHost(host)
      void saveSettings({ embedExternalHosts: next })
    }
    handleHome()
  }, [rawUrl, frameUrl, openExternal, settings.embedExternalHosts, saveSettings, handleHome])

  const handleReload = useCallback(() => {
    if (!frameUrl) return
    if (embedIssue || !iframeSrc || iframeSrc === 'about:blank') {
      retryEmbed()
      return
    }
    setEmbedIssue('')
    setEmbedErrorCode('')
    setFrameTitle('')
    setSourceStatus('loading')
    // Reload the page currently shown in the frame, not the one first opened.
    setIframeSrc(isDirect ? frameUrl : buildProxyFrameUrl(frameUrl))
    setReloadKey((key) => key + 1)
  }, [frameUrl, embedIssue, iframeSrc, isDirect, retryEmbed])

  const postFrameHistory = useCallback(
    (type: 'back' | 'forward') => {
      if (isDirect) return
      const win = iframeRef.current?.contentWindow
      if (!win) return
      try {
        win.postMessage({ source: 'perry-parent', type }, '*')
      } catch {
        // frame not ready yet
      }
    },
    [isDirect],
  )

  const handleFrameBack = useCallback(() => {
    if (embedNav.index <= 0) return
    postFrameHistory('back')
  }, [embedNav.index, postFrameHistory])

  const handleFrameForward = useCallback(() => {
    if (embedNav.index >= embedNav.stack.length - 1) return
    postFrameHistory('forward')
  }, [embedNav.index, embedNav.stack.length, postFrameHistory])

  const handleShare = useCallback(async () => {
    const target = isPublicHttpUrl(frameUrl) ? frameUrl : rawUrl
    if (!isPublicHttpUrl(target)) return
    const href = buildEmbedDeepLink(window.location.href, target, sourceName)
    const ok = await copyToClipboard(href)
    if (!ok) return
    setShared(true)
    if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current)
    shareTimerRef.current = window.setTimeout(() => {
      setShared(false)
      shareTimerRef.current = null
    }, 2200)
  }, [frameUrl, rawUrl, sourceName])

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
  const frameLoading = sourceStatus === 'loading' && !embedIssue

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell h-dvh flex flex-col overflow-hidden">
        <Navbar
          onNavigate={handleNavigate}
          frameActive={!!frameUrl}
          onHome={handleHome}
          sourceName={sourceName}
          sourceStatus={sourceStatus}
          frameUrl={frameUrl}
          rawUrl={rawUrl}
          authMode={authMode}
          perryId={perryId}
          avatar={settings.avatar}
          onOpenSettings={openSettings}
          activeKey={activeTab ?? 'home'}
        />

        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {frameUrl ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <EmbedToolbar
                label={embedLocationLabel(frameUrl || rawUrl)}
                title={frameTitle ? `${frameTitle} · ${frameUrl || rawUrl}` : frameUrl || rawUrl}
                canGoBack={!isDirect && embedNav.index > 0}
                canGoForward={!isDirect && embedNav.index < embedNav.stack.length - 1}
                historyAvailable={!isDirect}
                shared={shared}
                onBack={handleFrameBack}
                onForward={handleFrameForward}
                onReload={handleReload}
                onShare={() => void handleShare()}
              />
              <div
                className="relative min-h-0 flex-1 overflow-hidden"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
              >
                <iframe
                  key={reloadKey}
                  ref={iframeRef}
                  src={iframeSrc}
                  title={
                    `${sourceName || 'Source'}${frameTitle ? ` — ${frameTitle}` : ''} — embedded source`
                  }
                  onLoad={handleFrameLoad}
                  aria-busy={frameLoading ? true : undefined}
                  tabIndex={frameLoading || embedIssue ? -1 : 0}
                  className={`h-full w-full ${
                    frameLoading || embedIssue || iframeSrc === 'about:blank'
                      ? 'pointer-events-none opacity-0'
                      : ''
                  }`}
                  // Proxied frames get an opaque origin (no allow-same-origin) so
                  // third-party scripts can never touch app storage or APIs.
                  // Direct frames keep same-origin so the target site's own
                  // storage keeps working.
                  sandbox={
                    isDirect
                      ? 'allow-scripts allow-same-origin allow-forms allow-popups'
                      : 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox'
                  }
                  allow="fullscreen; autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="no-referrer-when-downgrade"
                />

                {frameLoading ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="absolute inset-0 grid place-items-center p-6"
                  >
                    <div className="flex max-w-xs flex-col items-center gap-3 text-center">
                      <SourceIcon
                        name={frameSource?.name || sourceName || 'Source'}
                        pkg={frameSource?.pkg}
                        iconUrl={frameSource?.iconUrl}
                        emoji={frameSource?.emoji}
                        url={(frameSource ? getValidSourceUrl(frameSource) : null) || frameUrl}
                        size={64}
                      />
                      <p className="max-w-full truncate text-[14px] font-semibold text-[#F5F5F7]">
                        {sourceName || hostOfUrl(frameUrl)}
                      </p>
                      <p className="flex items-center gap-2 text-[12.5px] font-medium text-white/50">
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-accent"
                        />
                        Opening {sourceName ? sourceName : 'source'}…
                      </p>
                    </div>
                  </div>
                ) : null}

                {embedIssue ? (
                  <div className="absolute inset-0 grid place-items-center p-5">
                    <div
                      role="alert"
                      className="glass-panel animate-rise w-full max-w-md rounded-[28px] p-6 shadow-tv-lg"
                    >
                      <p className="flex items-center gap-2 text-[12px] font-semibold text-[#FF9F0A]">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FF9F0A]" />
                        Embed blocked
                      </p>
                      <div className="mt-3 flex items-center gap-3">
                        <SourceIcon
                          name={frameSource?.name || sourceName || 'Source'}
                          pkg={frameSource?.pkg}
                          iconUrl={frameSource?.iconUrl}
                          emoji={frameSource?.emoji}
                          url={(frameSource ? getValidSourceUrl(frameSource) : null) || rawUrl || frameUrl}
                          size={40}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-semibold text-[#F5F5F7]">
                            {sourceName || hostOfUrl(rawUrl || frameUrl)}
                          </p>
                          <p
                            title={embedErrorCode || undefined}
                            className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-medium text-white/45"
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: isDirect ? '#FF9F0A' : '#64D2FF' }}
                            />
                            {isDirect ? 'Direct connection failed' : 'Proxy connection failed'}
                          </p>
                        </div>
                      </div>
                      <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
                        Embedded view unavailable
                      </h2>
                      <p className="mt-2.5 text-[13.5px] leading-relaxed text-white/60">{embedIssue}</p>
                      <div className="mt-5 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={retryEmbed}
                          className="btn-primary press flex-1 px-5 text-[14px]"
                        >
                          Try again
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const urlToOpen = isPublicHttpUrl(rawUrl) ? rawUrl : frameUrl
                            openExternal(urlToOpen)
                          }}
                          className="btn-glass press px-5 text-[14px]"
                        >
                          Open in Tab
                        </button>
                        <button
                          type="button"
                          onClick={dismissIssue}
                          className="btn-glass press px-5 text-[14px]"
                        >
                          Dismiss
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleAlwaysExternal}
                        className="press-sm mt-3 flex min-h-[44px] w-full items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] px-4 text-[12.5px] font-medium text-white/60 hover:bg-white/[0.06] hover:text-white"
                      >
                        Don&apos;t embed this site again
                      </button>
                      <button
                        type="button"
                        onClick={handleHome}
                        className="press-sm mt-1.5 min-h-[44px] w-full text-[13px] font-medium text-white/45 hover:text-white"
                      >
                        Back to home
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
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
              {/* Persistent slide-to-select dock — hidden while a source is embedded */}
              <MobileTabBar activeKey={activeTab ?? 'home'} onNavigate={handleNavigate} />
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
          externalHosts={settings.embedExternalHosts}
          onSetExternalHost={(host, external) => void handleSetExternalHost(host, external)}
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
