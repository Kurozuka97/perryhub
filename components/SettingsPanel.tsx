'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { UserSettings, ACCENT_OPTIONS } from '@/lib/types'
import { accentContrastOnDark, MIN_ACCENT_CONTRAST, parseAccent, resolveAccent } from '@/lib/accent'
import { version } from '@/package.json'
import { clearAppCache } from '@/lib/idb-cache'
import { exportSettingsText, mergeGuestSettings, parseSettingsFile } from '@/lib/settings-io'
import { clearRecentSearches, loadRecentSearches } from '@/lib/search-history'
import { isIosDevice, isStandaloneMode } from '@/lib/pwa'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  Grid2x2Plus,
  History,
  KeyRound,
  Languages,
  LoaderCircle,
  LogOut,
  Palette,
  Pencil,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import Toggle from './Toggle'
import Picker from './Picker'
import Icon from './Icon'
import BrandMark from './BrandMark'
import UserAvatar from './UserAvatar'
import AvatarPickerDialog from './AvatarPickerDialog'
import { useDialog } from '@/hooks/useDialog'
import type { AuthResult } from '@/hooks/useFirebase'

interface Props {
  open: boolean
  onClose: () => void
  settings: UserSettings
  onSave: (updates: Partial<UserSettings>) => Promise<boolean>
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
  /** Closes settings and switches the page to the “My Sites” destination. */
  onOpenMySites: () => void
}

const mono = 'var(--font-mono), monospace'

const TONE = {
  accent: 'var(--accent)',
  green: '#30D158',
  blue: '#5B8CFF',
  lilac: '#B58CFF',
  pink: '#FF6B9D',
  yellow: '#FFD60A',
  red: '#FF453A',
  gray: '#98989F',
} as const

const icons = {
  palette: <Icon icon={Palette} size="md" />,
  shield: <Icon icon={ShieldCheck} size="md" />,
  language: <Icon icon={Languages} size="md" />,
  trash: <Icon icon={Trash2} size="md" />,
  logout: <Icon icon={LogOut} size="md" />,
  history: <Icon icon={History} size="md" />,
  key: <Icon icon={KeyRound} size="md" />,
  download: <Icon icon={Download} size="md" />,
  upload: <Icon icon={Upload} size="md" />,
  phone: <Icon icon={Smartphone} size="md" />,
  chevron: <Icon icon={ChevronRight} size="sm" />,
  check: <Icon icon={Check} size="xs" />,
  sites: <Icon icon={Grid2x2Plus} size="md" />,
}

const fieldClass =
  'min-h-[48px] w-full rounded-[16px] border border-white/[0.1] bg-white/[0.06] px-4 text-[16px] text-[#F5F5F7] outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 disabled:opacity-60'

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-2 px-4 text-[13px] font-semibold tracking-[-0.01em] text-white/45">
      {children}
    </p>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <SectionLabel>{label}</SectionLabel>
      <div className="glass-panel divide-y divide-white/[0.06] overflow-hidden rounded-[22px]">
        {children}
      </div>
    </section>
  )
}

function RowIcon({ color, children }: { color: string; children: ReactNode }) {
  const background = color.startsWith('var(') ? 'rgb(var(--accent-rgb) / 0.16)' : `${color}24`
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
      style={{ background, color }}
    >
      {children}
    </span>
  )
}

function Row({
  icon,
  label,
  description,
  tone = TONE.blue,
  children,
}: {
  icon?: ReactNode
  label: string
  description?: string
  tone?: string
  children?: ReactNode
}) {
  return (
    <div className="flex min-h-[56px] items-center gap-3 px-4 py-3">
      {icon ? <RowIcon color={tone}>{icon}</RowIcon> : null}
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium leading-snug text-[#F5F5F7]">{label}</p>
        {description ? <p className="mt-0.5 text-[12px] leading-snug text-white/45">{description}</p> : null}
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

  // "Clear recent history" (Up Next shelf + recent searches) — two-tap confirm.
  const [historyState, setHistoryState] = useState<'idle' | 'confirm' | 'done'>('idle')
  const [recentSearchCount, setRecentSearchCount] = useState(0)
  const historyTimer = useRef<number | null>(null)
  const recentsCount = settings.recents?.length || 0
  const siteCount = settings.customSites?.length || 0
  const historyCount = recentsCount + recentSearchCount
  const recentsPart = recentsCount > 0 ? `${recentsCount} recent ${recentsCount === 1 ? 'source' : 'sources'}` : ''
  const searchesPart = recentSearchCount > 0 ? `${recentSearchCount} recent ${recentSearchCount === 1 ? 'search' : 'searches'}` : ''
  const historySummary = historyCount === 0
    ? 'Nothing on your Up Next shelf or in recent searches. Bookmarks stay.'
    : recentsCount > 0
      ? `Removes ${[recentsPart, searchesPart].filter(Boolean).join(' and ')} — progress notes and visit counts included. Bookmarks stay.`
      : `Removes ${searchesPart}. Bookmarks stay.`

  // Settings backup (export / import)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [importing, setImporting] = useState(false)

  // Profile icon picker — sits above the Settings panel.
  const [avatarOpen, setAvatarOpen] = useState(false)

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
      if (!(await onSave({ recents: [] }))) {
        setHistoryState('idle')
        return
      }
      setHistoryState('done')
      historyTimer.current = window.setTimeout(() => setHistoryState('idle'), 2400)
    } catch {
      setHistoryState('idle')
    }
  }, [historyState, onSave])

  const isUser = authMode === 'user' && !!perryId
  const syncOnline = status === 'online'
  const statusColor = status === 'online' ? 'var(--accent)' : status === 'error' ? '#FF453A' : '#FF9F0A'
  const statusLabel = status === 'online' ? 'Synced' : status === 'error' ? 'Sync error' : 'Connecting…'

  const resolvedAccent = resolveAccent(settings.accent)
  const [hexDraft, setHexDraft] = useState(resolvedAccent.hex)
  const [hexError, setHexError] = useState('')

  useEffect(() => {
    setHexDraft(resolvedAccent.hex)
    setHexError('')
  }, [resolvedAccent.hex])

  const applyCustomAccent = useCallback(
    (candidate: string, showError = true) => {
      const parsed = parseAccent(candidate)
      if (!parsed || !parsed.startsWith('#')) {
        if (showError) setHexError('Use a 6-digit hex code like #FF6B9D.')
        return false
      }
      if (accentContrastOnDark(parsed) < MIN_ACCENT_CONTRAST) {
        setHexDraft(parsed)
        setHexError('Too dark on this background — pick a brighter shade.')
        return false
      }
      setHexError('')
      setHexDraft(parsed)
      void onSave({ accent: parsed })
      return true
    },
    [onSave],
  )

  const handleHexBlur = () => {
    if (hexDraft.trim().toLowerCase() === resolvedAccent.hex.toLowerCase()) {
      setHexDraft(resolvedAccent.hex)
      setHexError('')
      return
    }
    const parsed = parseAccent(hexDraft)
    if (!parsed || !parsed.startsWith('#')) {
      setHexDraft(resolvedAccent.hex)
      setHexError('')
      return
    }
    applyCustomAccent(parsed)
  }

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
      if (!(await onSave(merged))) {
        setBackupMsg({ kind: 'error', text: 'Could not save the restored settings — try again.' })
        return
      }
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
            className="relative z-10 flex h-full w-full flex-col overflow-hidden bg-[var(--bg)] outline-none md:h-auto md:max-h-[86dvh] md:w-full md:max-w-lg md:rounded-[32px] md:border md:border-white/[0.09] md:bg-[var(--surface-solid)] md:shadow-tv-lg"
            style={{
              paddingTop: 'env(safe-area-inset-top)',
              paddingLeft: 'env(safe-area-inset-left)',
              paddingRight: 'env(safe-area-inset-right)',
            }}
          >
            {/* Drag handle (mobile) */}
            <div aria-hidden="true" className="flex justify-center pb-0.5 pt-2.5 md:hidden">
              <div className="h-1 w-10 rounded-full bg-white/25" />
            </div>

            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-2 md:pt-5">
              <div className="min-w-0">
                <p className="text-[12.5px] font-medium leading-none text-white/40">Your space · v{version}</p>
                <h1 className="mt-1.5 text-[30px] font-semibold leading-none tracking-[-0.03em] text-[#F5F5F7] md:text-[34px]">
                  Settings
                </h1>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="press glass flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.09] text-white/75 hover:text-white"
              >
                <Icon icon={X} size="md" />
              </button>
            </div>

            {/* Scrollable body */}
            <div
              className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-1 md:px-6"
              style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
            >
              {/* Profile card */}
              <div className="glass-panel relative overflow-hidden rounded-[24px] p-4">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full blur-[70px]"
                  style={{ background: 'rgb(var(--accent-rgb) / 0.2)' }}
                />
                <div className="relative flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setAvatarOpen(true)}
                    aria-label="Change profile icon"
                    className="press relative inline-flex shrink-0 rounded-[16px]"
                  >
                    <UserAvatar avatar={settings.avatar} isUser={isUser} size={52} shape="tile" />
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-1 -right-1 flex h-[26px] w-[26px] items-center justify-center rounded-full border border-white/[0.12] bg-[var(--surface-solid)] text-white/70 shadow-tv-sm"
                    >
                      <Icon icon={Pencil} size="xs" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[19px] font-semibold leading-tight tracking-[-0.02em] text-[#F5F5F7]">
                      {isUser ? perryId : 'Guest'}
                    </p>
                    <p className="mt-0.5 truncate text-[12.5px] text-white/45">
                      {isUser ? 'Perry Hub ID' : 'Guest session'}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{
                          background: statusColor,
                          boxShadow: syncOnline ? '0 0 8px rgb(var(--accent-rgb) / 0.8)' : 'none',
                        }}
                      />
                      <span
                        aria-live="polite"
                        className="text-[12px] font-medium"
                        style={{ color: syncOnline ? 'var(--accent)' : statusColor }}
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
                    className="btn-primary press relative mt-4 w-full text-[14px]"
                  >
                    Sign in or create ID
                    <Icon icon={ArrowRight} size="sm" />
                  </button>
                )}
              </div>

              {/* Appearance */}
              <Group label="Appearance">
                <div className="px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <RowIcon color={TONE.accent}>{icons.palette}</RowIcon>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium leading-snug text-[#F5F5F7]">Accent colour</p>
                      <p className="mt-0.5 text-[12px] leading-snug text-white/45">
                        Buttons, active tabs, highlights and focus rings
                      </p>
                    </div>
                  </div>

                  <div
                    role="group"
                    aria-label="Accent colour"
                    className="mt-3 grid grid-cols-4 justify-items-center gap-1.5 sm:grid-cols-7"
                  >
                    {ACCENT_OPTIONS.map((option) => {
                      const selected = !resolvedAccent.custom && resolvedAccent.value === option.id
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => onSave({ accent: option.id })}
                          aria-label={`${option.label} accent`}
                          aria-pressed={selected}
                          title={option.label}
                          className="press flex h-11 w-11 items-center justify-center rounded-full"
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[#0b0b0b] transition-shadow duration-200"
                            style={{
                              background: option.color,
                              color: option.ink,
                              boxShadow: selected
                                ? `0 0 0 2px var(--surface-solid), 0 0 0 4px ${option.color}`
                                : 'inset 0 0 0 1px rgba(255,255,255,0.12)',
                            }}
                          >
                            {selected ? icons.check : null}
                          </span>
                        </button>
                      )
                    })}

                    <label
                      title="Custom colour"
                      className="accent-custom-swatch press relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full"
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 items-center justify-center rounded-full transition-shadow duration-200"
                        style={{
                          background: resolvedAccent.custom
                            ? resolvedAccent.hex
                            : 'conic-gradient(from 210deg, #ff5f6d, #ffc371, #47cf73, #3dc9ff, #7c6cff, #ff5fcf, #ff5f6d)',
                          color: resolvedAccent.custom ? 'var(--accent-ink)' : '#0b0b0b',
                          boxShadow: resolvedAccent.custom
                            ? `0 0 0 2px var(--surface-solid), 0 0 0 4px ${resolvedAccent.hex}`
                            : 'inset 0 0 0 1px rgba(255,255,255,0.18)',
                        }}
                      >
                        {resolvedAccent.custom ? icons.check : <Icon icon={Palette} size="xs" />}
                      </span>
                      <input
                        type="color"
                        value={resolvedAccent.hex}
                        onChange={(event) => {
                          const parsed = parseAccent(event.target.value)
                          if (parsed) applyCustomAccent(parsed)
                        }}
                        aria-label="Custom accent colour"
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>

                  {hexError && !resolvedAccent.custom && (
                    <p role="alert" className="mt-2 text-[11.5px] leading-snug text-[#FF8A80]">
                      {hexError}
                    </p>
                  )}

                  {resolvedAccent.custom && (
                    <div className="mt-3 rounded-[16px] border border-white/[0.08] bg-white/[0.04] p-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-8 w-8 shrink-0 rounded-full border border-white/10"
                          style={{ background: resolvedAccent.hex }}
                        />
                        <label htmlFor="custom-accent-hex" className="sr-only">
                          Custom accent hex colour
                        </label>
                        <input
                          id="custom-accent-hex"
                          type="text"
                          value={hexDraft}
                          onChange={(event) => {
                            setHexDraft(event.target.value)
                            if (hexError) setHexError('')
                          }}
                          onBlur={handleHexBlur}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              applyCustomAccent(hexDraft)
                            }
                          }}
                          maxLength={7}
                          autoCapitalize="characters"
                          autoCorrect="off"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="#FF6B9D"
                          className="min-h-[40px] w-[116px] rounded-[12px] border border-white/[0.08] bg-white/[0.05] px-3 text-[15px] uppercase text-[#F5F5F7] outline-none placeholder:text-white/25 focus:border-white/20"
                          style={{ fontFamily: mono }}
                        />
                        <button
                          type="button"
                          onClick={() => applyCustomAccent(hexDraft)}
                          className="btn-glass press-sm min-h-[40px] px-3.5 text-[12.5px]"
                        >
                          Apply
                        </button>
                      </div>
                      <p
                        role={hexError ? 'alert' : undefined}
                        className={`mt-2 text-[11.5px] leading-snug ${hexError ? 'text-[#FF8A80]' : 'text-white/35'}`}
                      >
                        {hexError || 'Pick a colour or type a hex code. Bright shades stay readable on dark surfaces.'}
                      </p>
                    </div>
                  )}
                </div>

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
                  tone={TONE.blue}
                  label="Preferred language"
                  description="Filters the Library source lists"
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
                  <RowIcon color={TONE.pink}>{icons.sites}</RowIcon>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">My Sites</span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                      {siteCount > 0
                        ? `${siteCount} saved ${siteCount === 1 ? 'site' : 'sites'} · manage in the Library`
                        : 'Add your own websites to the Library, Home and search'}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-white/45"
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
                {(settings.embedExternalHosts?.length || 0) > 0 && (
                  <Row
                    icon={icons.sites}
                    tone={TONE.yellow}
                    label="Sites always opened in a new tab"
                    description={`${settings.embedExternalHosts!.length} ${
                      settings.embedExternalHosts!.length === 1 ? 'site is' : 'sites are'
                    } set to skip the embedded view`}
                  >
                    <button
                      type="button"
                      onClick={() => onSave({ embedExternalHosts: [] })}
                      className="btn-glass press-sm min-h-[36px] px-3 text-[12px]"
                    >
                      Reset
                    </button>
                  </Row>
                )}
              </Group>

              {/* Network */}
              <Group label="Network">
                <Row
                  icon={icons.shield}
                  tone={TONE.green}
                  label="Cloud sync"
                  description={uid ? `Account ID · ${uid.substring(0, 10)}…` : 'Connecting to your profile'}
                >
                  <span
                    className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium"
                    style={{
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
                  <RowIcon color={TONE.blue}>{icons.trash}</RowIcon>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">Clear cache</span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                      Removes cached sources, IPTV playlists and the offline shell. Bookmarks stay.
                    </span>
                  </span>
                  <span
                    aria-live="polite"
                    className="flex shrink-0 items-center gap-1 text-[12.5px] font-medium"
                    style={{
                      color: cacheState === 'done' ? 'var(--accent)' : cacheState === 'clearing' ? '#FF9F0A' : 'rgba(245,245,247,0.5)',
                    }}
                  >
                    {cacheState === 'clearing' ? (
                      <>
                        <Icon icon={LoaderCircle} size="xs" className="animate-spin-slow" />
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
                  <RowIcon color={TONE.accent}>{icons.history}</RowIcon>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">Clear recent history</span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                      {historySummary}
                    </span>
                  </span>
                  <span
                    aria-live="polite"
                    className="flex shrink-0 items-center gap-1 text-[12.5px] font-medium"
                    style={{
                      color: historyState === 'done'
                        ? 'var(--accent)'
                        : historyState === 'confirm'
                          ? '#FF9F0A'
                          : 'rgba(245,245,247,0.5)',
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
                  <RowIcon color={TONE.green}>{icons.download}</RowIcon>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">Export settings</span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                      Download bookmarks, recents, My Sites, IPTV favourites and preferences as a JSON file.
                    </span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-white/30">{icons.chevron}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                  className="press-sm flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px] disabled:cursor-default disabled:opacity-60"
                >
                  <RowIcon color={TONE.lilac}>{icons.upload}</RowIcon>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">
                      {importing ? 'Importing…' : 'Import backup'}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                      Restore a Perry Hub backup file. Bookmarks, recents, My Sites and favourites are merged with what you already have.
                    </span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-white/30">{icons.chevron}</span>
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
                    className={`mx-4 mb-3 mt-1 rounded-[14px] border px-3.5 py-2.5 text-[12.5px] font-medium leading-snug ${
                      backupMsg.kind === 'error'
                        ? 'border-[#FF453A]/25 bg-[#FF453A]/10 text-[#FFB4AE]'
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
                    <RowIcon color={TONE.blue}>{icons.phone}</RowIcon>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium leading-snug text-[#F5F5F7]">Add Perry Hub to your Home Screen</p>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[12.5px] leading-relaxed text-white/55">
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
                      <RowIcon color={TONE.yellow}>{icons.key}</RowIcon>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">Change password</span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                          Update the password for {perryId}. You&apos;ll need your current one.
                        </span>
                      </span>
                      {passwordNotice ? (
                        <span
                          role="status"
                          className="shrink-0 text-[12.5px] font-medium text-accent"
                        >
                          {passwordNotice}
                        </span>
                      ) : (
                        <span aria-hidden="true" className="shrink-0 text-white/30">{icons.chevron}</span>
                      )}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="press-sm flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px]"
                >
                  <RowIcon color={isUser ? TONE.gray : TONE.blue}>{icons.logout}</RowIcon>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium leading-snug text-[#F5F5F7]">
                      {isUser ? 'Log out' : 'Sign in or create ID'}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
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
                    className="press-sm flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left outline-offset-[-2px]"
                  >
                    <RowIcon color={TONE.red}>{icons.trash}</RowIcon>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-medium leading-snug text-[#FF6961]">
                        Delete account
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-snug text-white/45">
                        Permanently remove your Perry Hub ID and cloud data.
                      </span>
                    </span>
                  </button>
                )}
              </Group>

              <p className="pt-1 text-center text-[12px] text-white/25">
                Perry Hub v{version} · By Kuro
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>

    {/* Profile icon picker — sits above Settings */}
    <AvatarPickerDialog
      open={avatarOpen}
      avatar={settings.avatar}
      isUser={isUser}
      onClose={() => setAvatarOpen(false)}
      onSave={onSave}
    />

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
            className="glass-panel relative z-10 w-full max-w-sm rounded-[28px] bg-[var(--surface-solid)] p-5 shadow-tv-lg outline-none"
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-[#FF453A]/15 text-[#FF6961]"
            >
              {icons.trash}
            </span>
            <h2
              id="delete-account-title"
              className="mt-3.5 text-[21px] font-semibold leading-tight tracking-[-0.02em] text-[#F5F5F7]"
            >
              Delete account?
            </h2>
            <p id="delete-account-desc" className="mt-2 text-[13.5px] leading-relaxed text-white/55">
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
                  className="mb-1.5 block px-1 text-[12.5px] font-medium text-white/50"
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
                  className={fieldClass}
                />
              </div>

              {deleteError && (
                <p
                  role="alert"
                  className="rounded-[14px] border border-[#FF453A]/25 bg-[#FF453A]/10 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-[#FFB4AE]"
                >
                  {deleteError}
                </p>
              )}

              <div className="mt-1 flex gap-2.5">
                <button
                  type="button"
                  onClick={closeDeleteDialog}
                  disabled={deleting}
                  className="btn-glass press-sm flex-1 text-[14px] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#FF453A] px-4 text-[14px] font-semibold text-white disabled:opacity-60"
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
            className="glass-panel relative z-10 w-full max-w-sm rounded-[28px] bg-[var(--surface-solid)] p-5 shadow-tv-lg outline-none"
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-accent/15 text-accent"
            >
              {icons.key}
            </span>
            <h2
              id="change-password-title"
              className="mt-3.5 text-[21px] font-semibold leading-tight tracking-[-0.02em] text-[#F5F5F7]"
            >
              Change password
            </h2>
            <p id="change-password-desc" className="mt-2 text-[13.5px] leading-relaxed text-white/55">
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
                  className="mb-1.5 block px-1 text-[12.5px] font-medium text-white/50"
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
                  className={fieldClass}
                />
              </div>
              <div>
                <label
                  htmlFor="change-password-new"
                  className="mb-1.5 block px-1 text-[12.5px] font-medium text-white/50"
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
                  className={fieldClass}
                />
              </div>
              <div>
                <label
                  htmlFor="change-password-confirm"
                  className="mb-1.5 block px-1 text-[12.5px] font-medium text-white/50"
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
                  className={fieldClass}
                />
              </div>

              {passwordError && (
                <p
                  role="alert"
                  className="rounded-[14px] border border-[#FF453A]/25 bg-[#FF453A]/10 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-[#FFB4AE]"
                >
                  {passwordError}
                </p>
              )}

              <div className="mt-1 flex gap-2.5">
                <button
                  type="button"
                  onClick={closePasswordDialog}
                  disabled={changingPassword}
                  className="btn-glass press-sm flex-1 text-[14px] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="btn-primary press-sm flex-1 disabled:opacity-60"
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
