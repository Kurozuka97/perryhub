'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { UserSettings, DNS_OPTIONS, ACCENT_OPTIONS } from '@/lib/types'
import { clearAppCache } from '@/lib/idb-cache'
import { exportSettingsText, mergeGuestSettings, parseSettingsFile } from '@/lib/settings-io'
import { clearRecentSearches, loadRecentSearches } from '@/lib/search-history'
import { isIosDevice, isStandaloneMode } from '@/lib/pwa'
import Toggle from './Toggle'
import Picker from './Picker'
import { useDialog } from '@/hooks/useDialog'
import type { AuthResult } from '@/hooks/useFirebase'

interface Props {
  open: boolean
  onClose: () => void
  settings: UserSettings
  onSave: (updates: Partial<UserSettings>) => void
  langs: string[]
  uid: string
  status: 'connecting' | 'online' | 'error'
  perryId: string | null
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  onLogout: () => void
  /** Permanently deletes the signed-in Perry Hub ID and its cloud data. */
  onDeleteAccount: (password: string) => Promise<AuthResult>
  /** Changes the signed-in account's password (requires the current one). */
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<AuthResult>
  /** Called after the cache is wiped so the app can refetch fresh data. */
  onCacheCleared?: () => void | Promise<unknown>
  /** Closes settings and opens the Vault on the “My Sites” tab. */
  onOpenMySites: () => void
}

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

function Icon({ children, size = 17 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const icons = {
  palette: (
    <Icon>
      <circle cx="12" cy="12" r="9.5" />
      <circle cx="8.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="7.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="10" r="1.1" fill="currentColor" stroke="none" />
      <path d="M12 21.5c-1.4 0-2-1-2-2 0-1.3 1.2-1.6 1.2-2.8 0-1.1-.9-1.9-2-1.9" />
    </Icon>
  ),
  moon: (
    <Icon>
      <path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7Z" />
    </Icon>
  ),
  shield: (
    <Icon>
      <path d="M12 3l7.5 3v5.4c0 4.6-3.1 8.2-7.5 9.6-4.4-1.4-7.5-5-7.5-9.6V6z" />
    </Icon>
  ),
  language: (
    <Icon>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5c2.6 2.6 3.9 5.9 3.9 9.5s-1.3 6.9-3.9 9.5c-2.6-2.6-3.9-5.9-3.9-9.5S9.4 5.1 12 2.5Z" />
    </Icon>
  ),
  play: (
    <Icon>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M10 8.4l5.7 3.6-5.7 3.6z" fill="currentColor" stroke="none" />
    </Icon>
  ),
  globe: (
    <Icon>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M3 12h18" />
      <path d="M12 2.5c2.4 2.7 3.6 5.9 3.6 9.5s-1.2 6.8-3.6 9.5c-2.4-2.7-3.6-5.9-3.6-9.5S9.6 5.2 12 2.5Z" />
    </Icon>
  ),
  trash: (
    <Icon>
      <path d="M4 7h16" />
      <path d="M9.5 7V4.5h5V7" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v5.5M14 11v5.5" />
    </Icon>
  ),
  logout: (
    <Icon>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
      <path d="M15 8l4 4-4 4" />
      <path d="M19 12H9" />
    </Icon>
  ),
  history: (
    <Icon>
      <path d="M3.2 12a8.8 8.8 0 1 0 2.6-6.3" />
      <path d="M3 4.8v4.4h4.4" />
      <path d="M12 7.6V12l3 1.9" />
    </Icon>
  ),
  key: (
    <Icon>
      <circle cx="8" cy="15" r="4.2" />
      <path d="M11 12l8.5-8.5" />
      <path d="M16 7l3 3" />
      <path d="M13.5 9.5l2.5 2.5" />
    </Icon>
  ),
  download: (
    <Icon>
      <path d="M12 3v12" />
      <path d="m7 10.5 5 5 5-5" />
      <path d="M4.5 20h15" />
    </Icon>
  ),
  upload: (
    <Icon>
      <path d="M12 16V4" />
      <path d="m7 8.5 5-5 5 5" />
      <path d="M4.5 20h15" />
    </Icon>
  ),
  phone: (
    <Icon>
      <rect x="7" y="2.5" width="10" height="19" rx="2.4" />
      <path d="M11 18.5h2" />
    </Icon>
  ),
  chevron: (
    <Icon size={15}>
      <polyline points="9 6 15 12 9 18" />
    </Icon>
  ),
  check: (
    <Icon size={13}>
      <polyline points="4.5 12.5 9.5 17.5 19.5 6.5" />
    </Icon>
  ),
  sites: (
    <Icon>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <path d="M17 13.5v7M13.5 17h7" />
    </Icon>
  ),
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-1.5 px-4 text-[10px] uppercase tracking-[0.18em] text-white/35" style={{ fontFamily: mono }}>
      {children}
    </p>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <SectionLabel>{label}</SectionLabel>
      <div className="card divide-y divide-white/[0.05] overflow-hidden rounded-[20px]">
        {children}
      </div>
    </section>
  )
}

function Row({
  icon,
  label,
  description,
  children,
}: {
  icon?: ReactNode
  label: string
  description?: string
  children?: ReactNode
}) {
  return (
    <div className="flex min-h-[56px] items-center gap-3 px-4 py-3">
      {icon ? (
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.06] bg-white/[0.04] text-white/60"
        >
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium leading-snug text-white/90">{label}</p>
        {description ? <p className="mt-0.5 text-[11.5px] leading-snug text-white/45">{description}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-1">{children}</div> : null}
    </div>
  )
}

export default function SettingsPanel({
  open,
  onClose,
  settings,
  onSave,
  langs,
  uid,
  status,
  perryId,
  authMode,
  onLogout,
  onDeleteAccount,
  onChangePassword,
  onCacheCleared,
  onOpenMySites,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  useDialog(open, onClose, panelRef)

  const [cacheState, setCacheState] = useState<'idle' | 'clearing' | 'done'>('idle')
  const clearTimer = useRef<number | null>(null)

  // iOS "Add to Home Screen" tip (only in Safari, never inside installed app).
  const [showInstallTip, setShowInstallTip] = useState(false)
  useEffect(() => {
    setShowInstallTip(isIosDevice() && !isStandaloneMode())
  }, [])

  // "Clear recent history" (Continue shelf + recent searches) — two-tap confirm.
  const [historyState, setHistoryState] = useState<'idle' | 'confirm' | 'done'>('idle')
  const [recentSearchCount, setRecentSearchCount] = useState(0)
  const historyTimer = useRef<number | null>(null)
  const recentsCount = settings.recents?.length || 0
  const siteCount = settings.customSites?.length || 0
  const historyCount = recentsCount + recentSearchCount
  const recentsPart = recentsCount > 0 ? `${recentsCount} recent ${recentsCount === 1 ? 'source' : 'sources'}` : ''
  const searchesPart = recentSearchCount > 0 ? `${recentSearchCount} recent ${recentSearchCount === 1 ? 'search' : 'searches'}` : ''
  const historySummary = historyCount === 0
    ? 'Nothing on your Continue shelf or in recent searches. Bookmarks stay.'
    : recentsCount > 0
      ? `Removes ${[recentsPart, searchesPart].filter(Boolean).join(' and ')} — progress notes and visit counts included. Bookmarks stay.`
      : `Removes ${searchesPart}. Bookmarks stay.`

  // Settings backup (export / import)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [importing, setImporting] = useState(false)

  // Change-password dialog
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)
  const changingPasswordRef = useRef(false)
  const passwordDialogRef = useRef<HTMLDivElement>(null)
  const [passwordNotice, setPasswordNotice] = useState('')
  const noticeTimer = useRef<number | null>(null)

  const closePasswordDialog = useCallback(() => {
    if (changingPasswordRef.current) return
    setPasswordOpen(false)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordError('')
  }, [])
  useDialog(passwordOpen, closePasswordDialog, passwordDialogRef)

  // Delete-account confirmation dialog.
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  // Ref mirror of `deleting` so the dialog's Escape handler (registered once)
  // can refuse to close while a deletion is in flight.
  const deletingRef = useRef(false)
  const deleteDialogRef = useRef<HTMLDivElement>(null)

  const closeDeleteDialog = useCallback(() => {
    if (deletingRef.current) return
    setDeleteOpen(false)
    setDeletePassword('')
    setDeleteError('')
  }, [])
  useDialog(deleteOpen, closeDeleteDialog, deleteDialogRef)

  useEffect(() => {
    if (open) {
      setCacheState('idle')
      setBackupMsg(null)
      setHistoryState('idle')
      setRecentSearchCount(loadRecentSearches().length)
    } else {
      if (historyTimer.current) window.clearTimeout(historyTimer.current)
      setHistoryState('idle')
      deletingRef.current = false
      setDeleteOpen(false)
      setDeletePassword('')
      setDeleteError('')
      setDeleting(false)
      changingPasswordRef.current = false
      setPasswordOpen(false)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordError('')
      setChangingPassword(false)
      setBackupMsg(null)
    }
  }, [open])

  useEffect(() => {
    return () => {
      if (clearTimer.current) window.clearTimeout(clearTimer.current)
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
      if (historyTimer.current) window.clearTimeout(historyTimer.current)
    }
  }, [])

  const handleClearHistory = useCallback(async () => {
    if (historyState === 'done') return
    if (historyState !== 'confirm') {
      setHistoryState('confirm')
      if (historyTimer.current) window.clearTimeout(historyTimer.current)
      historyTimer.current = window.setTimeout(
        () => setHistoryState((state) => (state === 'confirm' ? 'idle' : state)),
        3200,
      )
      return
    }
    if (historyTimer.current) window.clearTimeout(historyTimer.current)
    try {
      clearRecentSearches()
      setRecentSearchCount(0)
      await onSave({ recents: [] })
      setHistoryState('done')
      historyTimer.current = window.setTimeout(() => setHistoryState('idle'), 2400)
    } catch {
      setHistoryState('idle')
    }
  }, [historyState, onSave])

  const isUser = authMode === 'user' && !!perryId
  const syncOnline = status === 'online'
  const statusColor = status === 'online' ? 'var(--accent)' : status === 'error' ? '#f87171' : '#fb923c'
  const statusLabel = status === 'online' ? 'Synced' : status === 'error' ? 'Sync error' : 'Connecting…'

  const accent = settings.accent || 'teal'
  const dnsLabel = DNS_OPTIONS.find((option) => option.value === settings.dnsProvider)?.label || 'Direct'

  const langOptions = useMemo(
    () => [
      { value: 'all', label: 'Global' },
      ...langs.map((lang) => ({ value: lang, label: lang.toUpperCase() })),
    ],
    [langs],
  )

  const handleClearCache = useCallback(async () => {
    if (cacheState === 'clearing') return
    setCacheState('clearing')
    try {
      await clearAppCache()
      if (onCacheCleared) await Promise.resolve(onCacheCleared())
    } catch {
      // Cache clearing is best-effort.
    }
    setCacheState('done')
    if (clearTimer.current) window.clearTimeout(clearTimer.current)
    clearTimer.current = window.setTimeout(() => setCacheState('idle'), 2400)
  }, [cacheState, onCacheCleared])

  const handleSignOut = () => {
    onLogout()
    onClose()
  }

  const openDeleteDialog = () => {
    setDeletePassword('')
    setDeleteError('')
    setDeleteOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (deletingRef.current) return
    if (!deletePassword) {
      setDeleteError('Enter your password to confirm')
      return
    }
    deletingRef.current = true
    setDeleting(true)
    setDeleteError('')
    try {
      const result = await onDeleteAccount(deletePassword)
      if (result.ok) {
        deletingRef.current = false
        setDeleting(false)
        setDeleteOpen(false)
        setDeletePassword('')
        onClose()
        return
      }
      setDeleteError(result.error)
    } catch {
      setDeleteError('Something went wrong — try again')
    }
    deletingRef.current = false
    setDeleting(false)
  }

  // ── Settings backup ───────────────────────────────────────────────────────
  const handleExport = () => {
    try {
      const text = exportSettingsText(settings)
      const blob = new Blob([text], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const stamp = new Date().toISOString().slice(0, 10)
      const link = document.createElement('a')
      link.href = url
      link.download = `perryhub-settings-${stamp}.json`
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      const counts: string[] = []
      if (settings.bookmarks?.length) counts.push(`${settings.bookmarks.length} bookmarks`)
      if (settings.recents?.length) counts.push(`${settings.recents.length} recents`)
      if (settings.iptvFavorites?.length) counts.push(`${settings.iptvFavorites.length} IPTV favourites`)
      if (settings.customSites?.length) counts.push(`${settings.customSites.length} My Sites`)
      setBackupMsg({
        kind: 'ok',
        text: counts.length ? `Backup downloaded (${counts.join(', ')}).` : 'Backup downloaded.',
      })
    } catch {
      setBackupMsg({ kind: 'error', text: 'Could not create the backup file on this device.' })
    }
  }

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || importing) return
    setImporting(true)
    setBackupMsg(null)
    try {
      if (file.size > 512 * 1024) {
        setBackupMsg({ kind: 'error', text: 'That file is too large to be a settings backup' })
        return
      }
      const text = await file.text()
      const parsed = parseSettingsFile(text)
      if (!parsed.ok) {
        setBackupMsg({ kind: 'error', text: parsed.error })
        return
      }
      // Union saved data (bookmarks / recents / My Sites / IPTV favourites)
      // with what is already here, while the imported file's preferences win.
      const merged = mergeGuestSettings(settings, parsed.settings, { preferGuestPrefs: true })
      await onSave(merged)
      setBackupMsg({ kind: 'ok', text: 'Backup restored. Your settings are now up to date.' })
    } catch {
      setBackupMsg({ kind: 'error', text: 'Could not read that file — try again.' })
    } finally {
      setImporting(false)
    }
  }

  // ── Change password ───────────────────────────────────────────────────────
  const openPasswordDialog = () => {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordError('')
    setPasswordOpen(true)
  }

  const handleConfirmPassword = async () => {
    if (changingPasswordRef.current) return
    if (!currentPassword) {
      setPasswordError('Enter your current password')
      return
    }
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match')
      return
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password')
      return
    }
    changingPasswordRef.current = true
    setChangingPassword(true)
    setPasswordError('')
    try {
      const result = await onChangePassword(currentPassword, newPassword)
      if (result.ok) {
        changingPasswordRef.current = false
        setChangingPassword(false)
        setPasswordOpen(false)
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        setPasswordNotice('Password updated')
        if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
        noticeTimer.current = window.setTimeout(() => setPasswordNotice(''), 3600)
        return
      }
      setPasswordError(result.error)
    } catch {
      setPasswordError('Something went wrong — try again')
    }
    changingPasswordRef.current = false
    setChangingPassword(false)
  }

  return (
    <>
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[200] flex items-stretch justify-center md:items-center md:p-6"
        >
          <div
            onClick={onClose}
            aria-hidden="true"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />

          {/* Full-screen on phones · centered modal on desktop */}
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            tabIndex={-1}
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={{ type: 'spring', damping: 34, stiffness: 380 }}
            className="relative z-10 flex h-full w-full flex-col overflow-hidden bg-[var(--bg)] outline-none md:h-auto md:max-h-[86dvh] md:w-full md:max-w-lg md:rounded-[28px] md:border md:border-white/[0.09] md:shadow-[0_32px_90px_rgba(0,0,0,0.7)]"
            style={{
              paddingTop: 'env(safe-area-inset-top)',
              paddingLeft: 'env(safe-area-inset-left)',
              paddingRight: 'env(safe-area-inset-right)',
            }}
          >
            {/* Drag handle (mobile) */}
            <div aria-hidden="true" className="flex justify-center pb-0.5 pt-2.5 md:hidden">
              <div className="h-1 w-10 rounded-full bg-white/20" />
            </div>

            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-2 md:pt-5">
              <div className="min-w-0">
                <p className="text-[9.5px] uppercase tracking-[0.22em] text-white/35" style={{ fontFamily: mono }}>
                  Your space
                </p>
                <h1
                  className="mt-1 text-[30px] leading-none tracking-[0.08em] text-white md:text-[34px]"
                  style={{ fontFamily: display }}
                >
                  SETTINGS
                </h1>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/70 hover:text-white"
              >
                <Icon size={14}>
                  <path d="M5 5l14 14M19 5L5 19" />
                </Icon>
              </button>
            </div>

            {/* Scrollable body */}
            <div
              className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-1 md:px-6"
              style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
            >
              {/* Profile card */}
              <div className="card relative overflow-hidden rounded-[22px] p-4">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full blur-[70px]"
                  style={{ background: 'rgb(var(--accent-rgb) / 0.22)' }}
                />
                <div className="relative flex items-center gap-4">
                  <span
                    aria-hidden="true"
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] border text-[28px] leading-none"
                    style={{
                      fontFamily: display,
                      color: isUser ? 'var(--accent)' : 'rgba(255,255,255,0.6)',
                      background: isUser ? 'rgb(var(--accent-rgb) / 0.14)' : 'rgba(255,255,255,0.05)',
                      borderColor: isUser ? 'rgb(var(--accent-rgb) / 0.35)' : 'rgba(255,255,255,0.1)',
                    }}
                  >
                    {isUser ? perryId!.charAt(0).toUpperCase() : (
                      <Icon size={24}>
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                      </Icon>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[18px] font-semibold leading-tight text-white/95">
                      {isUser ? perryId : 'Guest'}
                    </p>
                    <p className="mt-1 truncate text-[10px] uppercase tracking-[0.16em] text-white/40" style={{ fontFamily: mono }}>
                      {isUser ? 'Perry Hub ID' : 'Guest session'}
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{
                          background: statusColor,
                          boxShadow: syncOnline ? '0 0 6px rgb(var(--accent-rgb) / 0.8)' : 'none',
                        }}
                      />
                      <span
                        aria-live="polite"
                        className="text-[9.5px] uppercase tracking-[0.14em]"
                        style={{ fontFamily: mono, color: syncOnline ? 'var(--accent)' : statusColor }}
                      >
                        {isUser ? statusLabel : 'Local only'}
                      </span>
                    </div>
                  </div>
                </div>
                {!isUser && (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="press relative mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-ink"
                  >
                    Sign in or create ID
                    <Icon size={15}>
                      <path d="M5 12h14" />
                      <path d="m13 6 6 6-6 6" />
                    </Icon>
                  </button>
                )}
              </div>

              {/* Appearance */}
              <Group label="Appearance">
                <Row
                  icon={icons.palette}
                  label="Accent colour"
                  description="Buttons, highlights and focus rings"
                >
                  <div role="group" aria-label="Accent colour" className="flex items-center gap-0.5">
                    {ACCENT_OPTIONS.map((option) => {
                      const selected = accent === option.id
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => onSave({ accent: option.id })}
                          aria-label={`${option.label} accent`}
                          aria-pressed={selected}
                          className="press flex h-11 w-11 items-center justify-center rounded-full"
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#0b0b0b] transition-shadow duration-200"
                            style={{
                              background: option.color,
                              boxShadow: selected
                                ? `0 0 0 2px var(--surface), 0 0 0 4px ${option.color}`
                                : 'inset 0 0 0 1px rgba(255,255,255,0.12)',
                            }}
                          >
                            {selected ? icons.check : null}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </Row>

                <Toggle
                  enabled={!!settings.amoled}
                  onToggle={() => onSave({ amoled: !settings.amoled })}
                  label="AMOLED black"
                  description="True black background for OLED screens"
                />
              </Group>

              {/* Content */}
              <Group label="Content">
                <Toggle
                  enabled={settings.showNSFW}
                  onToggle={() => onSave({ showNSFW: !settings.showNSFW })}
                  label="Show 18+ sources"
                  description="Include NSFW-labelled sources in listings"
                />
                <Row
                  icon={icons.language}
                  label="Preferred language"
                  description="Filters the Vault source lists"
                >
                  <Picker
                    value={settings.prefLang}
                    options={langOptions}
                    onChange={(value) => onSave({ prefLang: value })}
                    ariaLabel="Preferred source language"
                    style={{ minWidth: 96 }}
                  />
                </Row>
                <button
                  type="button"
                  onClick={onOpenMySites}
                  className="press-sm flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px]"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.06] bg-white/[0.04] text-white/60"
                  >
                    {icons.sites}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-white/90">My Sites</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                      {siteCount > 0
                        ? `${siteCount} saved ${siteCount === 1 ? 'site' : 'sites'} · manage in the Vault`
                        : 'Add your own websites to the Vault, Home and search'}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex shrink-0 items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-white/50"
                    style={{ fontFamily: mono }}
                  >
                    Manage
                    {icons.chevron}
                  </span>
                </button>
              </Group>

              {/* Playback */}
              <Group label="Playback">
                <Toggle
                  enabled={!!settings.preferExternal}
                  onToggle={() => onSave({ preferExternal: !settings.preferExternal })}
                  label="Open in new tab by default"
                  description="Makes “Open in New Tab” the primary action on every source"
                />
              </Group>

              {/* Network */}
              <Group label="Network & DNS">
                <Row
                  icon={icons.globe}
                  label="DNS provider"
                  description="Used when embedded sites are routed through the proxy"
                >
                  <Picker
                    value={settings.dnsProvider}
                    options={DNS_OPTIONS}
                    onChange={(value) => onSave({ dnsProvider: value })}
                    ariaLabel="DNS provider"
                    style={{ minWidth: 104 }}
                  />
                </Row>
                <Row icon={icons.shield} label="Cloud sync" description={uid ? `Account ID · ${uid.substring(0, 10)}…` : 'Connecting to your profile'}>
                  <span
                    className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9.5px] uppercase tracking-[0.1em]"
                    style={{
                      fontFamily: mono,
                      color: syncOnline ? 'var(--accent)' : statusColor,
                      borderColor: syncOnline ? 'rgb(var(--accent-rgb) / 0.3)' : `${statusColor}55`,
                      background: syncOnline ? 'rgb(var(--accent-rgb) / 0.1)' : `${statusColor}14`,
                    }}
                  >
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: 'currentColor' }} />
                    {statusLabel}
                  </span>
                </Row>
              </Group>

              {/* Storage */}
              <Group label="Storage">
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  disabled={cacheState === 'clearing'}
                  className="press-sm flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px] disabled:cursor-default"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.06] bg-white/[0.04] text-white/60"
                  >
                    {icons.trash}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-white/90">Clear cache</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                      Removes cached sources, IPTV playlists and the offline shell. Bookmarks stay.
                    </span>
                  </span>
                  <span
                    aria-live="polite"
                    className="flex shrink-0 items-center gap-1 text-[10px] uppercase tracking-[0.1em]"
                    style={{
                      fontFamily: mono,
                      color: cacheState === 'done' ? 'var(--accent)' : cacheState === 'clearing' ? '#fb923c' : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    {cacheState === 'clearing' ? (
                      <>
                        <svg className="animate-spin-slow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                        </svg>
                        Clearing
                      </>
                    ) : cacheState === 'done' ? (
                      <>
                        {icons.check}
                        Cleared
                      </>
                    ) : (
                      <>
                        Clear
                        {icons.chevron}
                      </>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  disabled={historyCount === 0 && historyState !== 'done'}
                  className="press-sm flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px] disabled:cursor-default disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.06] bg-white/[0.04] text-white/60"
                  >
                    {icons.history}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-white/90">Clear recent history</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                      {historySummary}
                    </span>
                  </span>
                  <span
                    aria-live="polite"
                    className="flex shrink-0 items-center gap-1 text-[10px] uppercase tracking-[0.1em]"
                    style={{
                      fontFamily: mono,
                      color: historyState === 'done'
                        ? 'var(--accent)'
                        : historyState === 'confirm'
                          ? '#fb923c'
                          : 'rgba(255,255,255,0.5)',
                    }}
                  >
                    {historyState === 'confirm' ? (
                      'Tap again'
                    ) : historyState === 'done' ? (
                      <>
                        {icons.check}
                        Cleared
                      </>
                    ) : (
                      <>
                        Clear
                        {icons.chevron}
                      </>
                    )}
                  </span>
                </button>
              </Group>

              {/* Backup & restore */}
              <Group label="Backup & restore">
                <button
                  type="button"
                  onClick={handleExport}
                  className="press-sm flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px]"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.06] bg-white/[0.04] text-white/60"
                  >
                    {icons.download}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-white/90">Export settings</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                      Download bookmarks, recents, My Sites, IPTV favourites and preferences as a JSON file.
                    </span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-white/35">{icons.chevron}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                  className="press-sm flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px] disabled:cursor-default disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.06] bg-white/[0.04] text-white/60"
                  >
                    {icons.upload}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-white/90">
                      {importing ? 'Importing…' : 'Import backup'}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                      Restore a Perry Hub backup file. Bookmarks, recents, My Sites and favourites are merged with what you already have.
                    </span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-white/35">{icons.chevron}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                />
                {backupMsg && (
                  <p
                    role={backupMsg.kind === 'error' ? 'alert' : 'status'}
                    className={`mx-4 mb-3 mt-1 rounded-xl border px-3 py-2 text-[12px] font-medium leading-snug ${
                      backupMsg.kind === 'error'
                        ? 'border-[#f87171]/25 bg-[#f87171]/10 text-[#fecaca]'
                        : 'border-accent/25 bg-accent/[0.08] text-white/80'
                    }`}
                  >
                    {backupMsg.text}
                  </p>
                )}
              </Group>

              {/* iOS install guide — only shown in mobile Safari, before installing */}
              {showInstallTip && (
                <Group label="Install on iPhone">
                  <div className="flex items-start gap-3 px-4 py-3.5">
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-accent/25 bg-accent/[0.1] text-accent"
                    >
                      {icons.phone}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium leading-snug text-white/90">Add Perry Hub to your Home Screen</p>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-white/55">
                        <li>Tap the <span className="font-semibold text-white/80">Share</span> button in Safari&apos;s toolbar.</li>
                        <li>Scroll down and choose <span className="font-semibold text-white/80">Add to Home Screen</span>.</li>
                        <li>Tap <span className="font-semibold text-white/80">Add</span> — Perry Hub opens full screen with offline support.</li>
                      </ol>
                    </div>
                  </div>
                </Group>
              )}

              {/* Account action */}
              <Group label="Account">
                {isUser && (
                  <>
                    <button
                      type="button"
                      onClick={openPasswordDialog}
                      className="press-sm flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px]"
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-white/[0.08] bg-white/[0.04] text-white/60"
                      >
                        {icons.key}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium leading-snug text-white/90">Change password</span>
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                          Update the password for {perryId}. You&apos;ll need your current one.
                        </span>
                      </span>
                      {passwordNotice ? (
                        <span
                          role="status"
                          className="shrink-0 text-[10px] uppercase tracking-[0.1em] text-accent"
                          style={{ fontFamily: mono }}
                        >
                          {passwordNotice}
                        </span>
                      ) : (
                        <span aria-hidden="true" className="shrink-0 text-white/35">{icons.chevron}</span>
                      )}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="press-sm flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px]"
                  style={{ color: isUser ? 'rgba(255,255,255,0.9)' : 'var(--accent)' }}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border"
                    style={{
                      borderColor: isUser ? 'rgba(255,255,255,0.08)' : 'rgb(var(--accent-rgb) / 0.25)',
                      background: isUser ? 'rgba(255,255,255,0.04)' : 'rgb(var(--accent-rgb) / 0.1)',
                    }}
                  >
                    {icons.logout}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug">
                      {isUser ? 'Log out' : 'Sign in or create ID'}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                      {isUser
                        ? 'Sign out on this device. Your cloud settings stay safe.'
                        : 'Leave guest mode and return to the sign-in screen.'}
                    </span>
                  </span>
                </button>
                {isUser && (
                  <button
                    type="button"
                    onClick={openDeleteDialog}
                    className="press-sm flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left text-[#fca5a5] outline-offset-[-2px]"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border border-[#f87171]/25 bg-[#f87171]/10"
                    >
                      {icons.trash}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-medium leading-snug text-[#f87171]">
                        Delete account
                      </span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-white/45">
                        Permanently remove your Perry Hub ID and cloud data.
                      </span>
                    </span>
                  </button>
                )}
              </Group>

              <p
                className="pt-1 text-center text-[9.5px] uppercase tracking-[0.16em] text-white/25"
                style={{ fontFamily: mono }}
              >
                Perry Hub v2.1 · By Kuro
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>

    {/* Delete-account confirmation — sits above Settings */}
    <AnimatePresence>
      {deleteOpen && (
        <motion.div
          key="delete-account"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[220] flex items-end justify-center p-4 sm:items-center"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <div
            onClick={closeDeleteDialog}
            aria-hidden="true"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />
          <motion.div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            aria-describedby="delete-account-desc"
            tabIndex={-1}
            initial={{ opacity: 0, y: 26, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: 'spring', damping: 32, stiffness: 380 }}
            className="card relative z-10 w-full max-w-sm rounded-[24px] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.7)] outline-none"
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-[#f87171]/25 bg-[#f87171]/10 text-[#f87171]"
            >
              {icons.trash}
            </span>
            <h2
              id="delete-account-title"
              className="mt-3.5 text-[21px] leading-tight text-white"
              style={{ fontFamily: display, letterSpacing: '0.03em' }}
            >
              DELETE ACCOUNT?
            </h2>
            <p id="delete-account-desc" className="mt-2 text-[13px] leading-relaxed text-white/55">
              This permanently deletes{' '}
              <span className="font-semibold text-white/85">{perryId}</span> and removes your
              bookmarks, recents and settings from the cloud. This can&apos;t be undone.
            </p>

            <form
              className="mt-4 flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                handleConfirmDelete()
              }}
            >
              <div>
                <label
                  htmlFor="delete-account-password"
                  className="mb-1.5 block px-1 text-[10px] uppercase tracking-[0.16em] text-white/45"
                  style={{ fontFamily: mono }}
                >
                  Confirm with your password
                </label>
                <input
                  id="delete-account-password"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value)
                    if (deleteError) setDeleteError('')
                  }}
                  placeholder="Your password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  disabled={deleting}
                  aria-invalid={!!deleteError}
                  className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 text-[16px] text-white/95 outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 disabled:opacity-60"
                />
              </div>

              {deleteError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[#f87171]/25 bg-[#f87171]/10 px-3 py-2 text-[12.5px] font-medium leading-snug text-[#fecaca]"
                >
                  {deleteError}
                </p>
              )}

              <div className="mt-1 flex gap-2.5">
                <button
                  type="button"
                  onClick={closeDeleteDialog}
                  disabled={deleting}
                  className="press-sm flex min-h-[48px] flex-1 items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.04] px-4 text-[13.5px] font-semibold text-white/85 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#ef4444] px-4 text-[13.5px] font-semibold text-white disabled:opacity-60"
                >
                  {deleting && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                    />
                  )}
                  {deleting ? 'Deleting…' : 'Delete forever'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>

    {/* Change-password dialog — sits above Settings */}
    <AnimatePresence>
      {passwordOpen && (
        <motion.div
          key="change-password"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[220] flex items-end justify-center p-4 sm:items-center"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <div
            onClick={closePasswordDialog}
            aria-hidden="true"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />
          <motion.div
            ref={passwordDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-title"
            aria-describedby="change-password-desc"
            tabIndex={-1}
            initial={{ opacity: 0, y: 26, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: 'spring', damping: 32, stiffness: 380 }}
            className="card relative z-10 w-full max-w-sm rounded-[24px] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.7)] outline-none"
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-accent/25 bg-accent/[0.1] text-accent"
            >
              {icons.key}
            </span>
            <h2
              id="change-password-title"
              className="mt-3.5 text-[21px] leading-tight text-white"
              style={{ fontFamily: display, letterSpacing: '0.03em' }}
            >
              CHANGE PASSWORD
            </h2>
            <p id="change-password-desc" className="mt-2 text-[13px] leading-relaxed text-white/55">
              Choose a new password for{' '}
              <span className="font-semibold text-white/85">{perryId}</span>. Use at least 6 characters.
            </p>

            <form
              className="mt-4 flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                void handleConfirmPassword()
              }}
            >
              <div>
                <label
                  htmlFor="change-password-current"
                  className="mb-1.5 block px-1 text-[10px] uppercase tracking-[0.16em] text-white/45"
                  style={{ fontFamily: mono }}
                >
                  Current password
                </label>
                <input
                  id="change-password-current"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value)
                    if (passwordError) setPasswordError('')
                  }}
                  placeholder="Current password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="current-password"
                  enterKeyHint="next"
                  disabled={changingPassword}
                  className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 text-[16px] text-white/95 outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 disabled:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="change-password-new"
                  className="mb-1.5 block px-1 text-[10px] uppercase tracking-[0.16em] text-white/45"
                  style={{ fontFamily: mono }}
                >
                  New password
                </label>
                <input
                  id="change-password-new"
                  type="password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value)
                    if (passwordError) setPasswordError('')
                  }}
                  placeholder="At least 6 characters"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="new-password"
                  enterKeyHint="next"
                  disabled={changingPassword}
                  className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 text-[16px] text-white/95 outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 disabled:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="change-password-confirm"
                  className="mb-1.5 block px-1 text-[10px] uppercase tracking-[0.16em] text-white/45"
                  style={{ fontFamily: mono }}
                >
                  Confirm new password
                </label>
                <input
                  id="change-password-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    if (passwordError) setPasswordError('')
                  }}
                  placeholder="Repeat new password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="new-password"
                  enterKeyHint="done"
                  disabled={changingPassword}
                  aria-invalid={!!passwordError}
                  className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 text-[16px] text-white/95 outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 disabled:opacity-60"
                />
              </div>

              {passwordError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[#f87171]/25 bg-[#f87171]/10 px-3 py-2 text-[12.5px] font-medium leading-snug text-[#fecaca]"
                >
                  {passwordError}
                </p>
              )}

              <div className="mt-1 flex gap-2.5">
                <button
                  type="button"
                  onClick={closePasswordDialog}
                  disabled={changingPassword}
                  className="press-sm flex min-h-[48px] flex-1 items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.04] px-4 text-[13.5px] font-semibold text-white/85 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[13.5px] font-semibold text-accent-ink disabled:opacity-60"
                >
                  {changingPassword && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                    />
                  )}
                  {changingPassword ? 'Updating…' : 'Update password'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  )
}
