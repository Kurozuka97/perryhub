'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { CustomSite, Source, Tab, TAB_META } from '@/lib/types'
import { getValidSourceUrl, cleanSourceName } from '@/lib/source-utils'
import {
  checkSourceHealth,
  recheckSourceHealth,
  type SourceHealthStatus,
} from '@/lib/source-health'
import { domainOf, timeAgo } from '@/lib/format'
import { SITE_ICON_SIZES } from '@/lib/site-icon'
import { Bookmark, ExternalLink, Pencil, Play, Trash2, X } from 'lucide-react'
import { useDialog } from '@/hooks/useDialog'
import Icon from './Icon'
import SourceIcon from './SourceIcon'

export type DetailOrigin = Tab | 'bookmarks' | 'recents' | 'mysites'

interface Props {
  source: Source | null
  origin?: DetailOrigin
  preferExternal?: boolean
  onClose: () => void
  onOpenEmbedded: (url: string, name: string) => void
  onBookmark: (source: Source) => void
  isBookmarked: (url: string) => boolean
  /** Existing progress note when viewing a recent entry. */
  recentNote?: string
  /** Persists a progress note on a recent entry (e.g. "Ch. 42"). */
  onSaveRecentNote?: (url: string, note: string) => Promise<void> | void
  /** Matching saved entry when viewing a “My Sites” item. */
  savedSite?: CustomSite | null
  onEditSite?: (site: CustomSite) => void
  onRemoveSite?: (site: CustomSite) => void
}

const HEALTH: Record<SourceHealthStatus, { dot: string; text: string; label: string; hint: string }> = {
  checking: { dot: '#60a5fa', text: 'rgba(238,247,247,0.7)', label: 'Checking availability…', hint: 'Probing the source without loading the page.' },
  ok: { dot: '#4ade80', text: '#4ade80', label: 'Reachable', hint: 'Responded quickly — should open fine.' },
  slow: { dot: '#fb923c', text: '#fb923c', label: 'Slow response', hint: 'The site is taking a while to answer.' },
  blocked: { dot: '#facc15', text: '#facc15', label: 'Blocks embedding', hint: 'Use Open in New Tab to visit it directly.' },
  dead: { dot: '#f87171', text: '#f87171', label: 'Unreachable right now', hint: 'The site did not respond — it may be down.' },
}

const mono = 'var(--font-mono), monospace'

function SheetContent({
  source,
  origin,
  preferExternal,
  onClose,
  onOpenEmbedded,
  onBookmark,
  isBookmarked,
  recentNote,
  onSaveRecentNote,
  savedSite,
  onEditSite,
  onRemoveSite,
}: Props & { source: Source }) {
  const sheetRef = useRef<HTMLDivElement>(null)
  useDialog(true, onClose, sheetRef)

  // Two-tap removal for saved sites so a stray tap can't delete one.
  const [confirmRemove, setConfirmRemove] = useState(false)
  const removeTimer = useRef<number | null>(null)
  useEffect(() => {
    return () => {
      if (removeTimer.current) window.clearTimeout(removeTimer.current)
    }
  }, [])
  const handleRemoveSite = () => {
    if (!savedSite || !onRemoveSite) return
    if (!confirmRemove) {
      setConfirmRemove(true)
      if (removeTimer.current) window.clearTimeout(removeTimer.current)
      removeTimer.current = window.setTimeout(() => setConfirmRemove(false), 3500)
      return
    }
    if (removeTimer.current) window.clearTimeout(removeTimer.current)
    setConfirmRemove(false)
    onRemoveSite(savedSite)
    onClose()
  }

  const url = getValidSourceUrl(source) || ''
  const hasUrl = url !== ''
  const name = cleanSourceName(source.name)
  const domain = domainOf(url)
  const meta = origin && origin !== 'recents' ? TAB_META[origin] : null

  const [health, setHealth] = useState<SourceHealthStatus>('checking')
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    if (!hasUrl) {
      setHealth('dead')
      return
    }
    setHealth('checking')
    setCheckedAt(null)
    checkSourceHealth(url, (status, at) => {
      if (!alive) return
      setHealth(status)
      if (typeof at === 'number') setCheckedAt(at)
    })
    return () => {
      alive = false
    }
  }, [url, hasUrl])

  const handleRecheck = () => {
    if (!hasUrl) return
    recheckSourceHealth(url, (status, at) => {
      setHealth(status)
      if (status !== 'checking') setCheckedAt(typeof at === 'number' ? at : Date.now())
    })
  }

  // Progress note (recents only)
  const [note, setNote] = useState(recentNote || '')
  const [noteState, setNoteState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const noteTimer = useRef<number | null>(null)
  useEffect(() => {
    return () => {
      if (noteTimer.current) window.clearTimeout(noteTimer.current)
    }
  }, [])
  const handleSaveNote = async () => {
    if (!onSaveRecentNote || !hasUrl || noteState === 'saving') return
    setNoteState('saving')
    try {
      await onSaveRecentNote(url, note)
      setNoteState('saved')
      if (noteTimer.current) window.clearTimeout(noteTimer.current)
      noteTimer.current = window.setTimeout(() => setNoteState('idle'), 2200)
    } catch {
      setNoteState('error')
    }
  }

  const handleEmbedded = () => {
    if (!hasUrl) return
    onOpenEmbedded(url, name)
    onClose()
  }

  const handleExternal = () => {
    if (!hasUrl) return
    window.open(url, '_blank', 'noopener,noreferrer')
    onClose()
  }

  const bookmarked = hasUrl ? isBookmarked(url) : false
  const b = HEALTH[health]
  const lang = (source.lang || '').toUpperCase()

  const sectionLabel = meta ? meta.label.toLowerCase() : origin === 'recents' ? 'recently visited' : 'listed'
  const description =
    origin === 'mysites'
      ? `“${name}” is one of your saved sites, hosted at ${domain}. ` +
        'Open it embedded right here, or switch to a new tab if the site blocks embedding.'
      : `“${name}” is a ${sectionLabel} source${lang ? ` in ${lang}` : ''} hosted at ${domain}. ` +
        (origin === 'anime'
          ? 'Stream it inside Perry Hub, or open the original site in a new tab if it refuses to be embedded.'
          : 'Open it embedded right here, or switch to a new tab if the site blocks embedding.')

  const primaryExternal = preferExternal

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        aria-hidden="true"
      />

      <motion.div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${name} details`}
        tabIndex={-1}
        initial={{ opacity: 0, y: 48, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 36, scale: 0.98 }}
        transition={{ type: 'spring', damping: 32, stiffness: 380 }}
        className="relative w-full md:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain outline-none rounded-t-[28px] md:rounded-[28px] bg-surface border-t md:border border-white/[0.09] shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}
      >
        {/* Drag handle (mobile) */}
        <div aria-hidden="true" className="md:hidden flex justify-center pt-2.5 pb-1">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="press absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] border border-white/[0.08] text-white/70 hover:text-white"
        >
          <Icon icon={X} size="sm" />
        </button>

        {/* Hero */}
        <div className="px-5 pt-3 pb-1">
          <div className="flex items-start gap-4">
            <SourceIcon
              pkg={source.pkg}
              iconUrl={source.iconUrl}
              url={hasUrl ? url : undefined}
              emoji={source.emoji}
              name={name}
              size={SITE_ICON_SIZES.hero}
            />
            <div className="min-w-0 flex-1 pr-10 pt-0.5">
              <h2 className="text-[20px] font-semibold leading-tight text-white/95 break-words">{name}</h2>
              <p className="mt-1 truncate text-[11.5px] text-white/45" style={{ fontFamily: mono }}>{domain}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {meta && (
              <span
                className="rounded-full px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em]"
                style={{ fontFamily: mono, color: meta.color, background: `${meta.color}1f`, border: `1px solid ${meta.color}40` }}
              >
                {meta.label}
              </span>
            )}
            {lang && (
              <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[9.5px] uppercase tracking-[0.1em] text-white/60" style={{ fontFamily: mono }}>
                {lang}
              </span>
            )}
            {source.version && (
              <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[9.5px] uppercase tracking-[0.1em] text-white/45" style={{ fontFamily: mono }}>
                v{source.version}
              </span>
            )}
            {source.nsfw ? (
              <span className="rounded-full border border-[#ff8c42]/30 bg-[#ff8c42]/15 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#ff8c42]" style={{ fontFamily: mono }}>
                18+
              </span>
            ) : null}
          </div>
        </div>

        {/* Availability */}
        <div className="mx-5 mt-4 flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.035] px-4 py-3">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              background: b.dot,
              boxShadow: health === 'ok' || health === 'checking' ? `0 0 8px ${b.dot}80` : 'none',
              animation: health === 'checking' ? 'pulse 1.2s ease-in-out infinite' : undefined,
            }}
          />
          <div className="min-w-0 flex-1">
            <p className="text-[9.5px] uppercase tracking-[0.16em] text-white/35" style={{ fontFamily: mono }}>Availability</p>
            <p className="mt-0.5 truncate text-[13px] font-medium" style={{ color: b.text }} aria-live="polite">{b.label}</p>
            <p className="truncate text-[11px] text-white/35">
              {b.hint}
              {checkedAt && health !== 'checking'
                ? ` · checked ${timeAgo(new Date(checkedAt).toISOString())}`
                : ''}
            </p>
          </div>
          {health !== 'checking' && hasUrl && (
            <button
              type="button"
              onClick={handleRecheck}
              className="press min-h-[40px] shrink-0 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 text-[10px] uppercase tracking-[0.12em] text-white/60 hover:text-white"
              style={{ fontFamily: mono }}
            >
              Recheck
            </button>
          )}
        </div>

        {/* Description */}
        <p className="mt-4 px-5 text-[13.5px] leading-relaxed text-white/60">{description}</p>

        {/* Progress note — only for entries on the Continue shelf */}
        {origin === 'recents' && onSaveRecentNote && hasUrl && (
          <form
            className="mx-5 mt-4 rounded-2xl border border-white/[0.06] bg-white/[0.035] p-3.5"
            onSubmit={(e) => {
              e.preventDefault()
              void handleSaveNote()
            }}
          >
            <label
              htmlFor="recent-progress-note"
              className="block px-0.5 text-[9.5px] uppercase tracking-[0.16em] text-white/35"
              style={{ fontFamily: mono }}
            >
              Progress note
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="recent-progress-note"
                type="text"
                value={note}
                onChange={(e) => {
                  setNote(e.target.value.slice(0, 60))
                  if (noteState !== 'idle') setNoteState('idle')
                }}
                placeholder="e.g. Ch. 42 · S2 E5"
                maxLength={60}
                autoCapitalize="sentences"
                autoComplete="off"
                enterKeyHint="done"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 text-[16px] text-white/95 outline-none placeholder:text-white/25 focus:border-accent/50"
              />
              <button
                type="submit"
                disabled={noteState === 'saving'}
                className="press flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-accent px-4 text-[12.5px] font-semibold text-accent-ink disabled:opacity-60"
              >
                {noteState === 'saving' ? 'Saving…' : noteState === 'saved' ? 'Saved' : 'Save'}
              </button>
            </div>
            <p className="mt-1.5 px-0.5 text-[11px] leading-snug text-white/35" aria-live="polite">
              {noteState === 'error'
                ? 'Could not save the note — try again.'
                : 'Shown on your Continue shelf so you know where you left off.'}
            </p>
          </form>
        )}

        {/* Actions */}
        <div className="mt-5 space-y-2.5 px-5">
          {primaryExternal ? (
            <>
              <button
                type="button"
                onClick={handleExternal}
                disabled={!hasUrl}
                className="press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[14px] font-semibold text-accent-ink disabled:opacity-40"
              >
                <Icon icon={ExternalLink} size="sm" /> Open in New Tab
              </button>
              <div className="flex items-stretch gap-2.5">
                <button
                  type="button"
                  onClick={handleEmbedded}
                  disabled={!hasUrl}
                  className="press card flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[13px] font-medium text-white/80 disabled:opacity-40"
                >
                  <Icon icon={Play} size="sm" fill="currentColor" strokeWidth={2} /> Open embedded
                </button>
                <button
                  type="button"
                  onClick={() => onBookmark(source)}
                  disabled={!hasUrl}
                  aria-pressed={bookmarked}
                  aria-label={bookmarked ? 'Remove bookmark' : 'Add bookmark'}
                  className={`press flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-2xl border px-3.5 text-[12.5px] font-medium disabled:opacity-40 ${
                    bookmarked
                      ? 'border-accent/40 bg-accent/15 text-accent'
                      : 'border-white/[0.08] bg-white/[0.04] text-white/70'
                  }`}
                >
                  <Icon icon={Bookmark} size="sm" fill={bookmarked ? 'currentColor' : 'none'} strokeWidth={2} />
                  <span>{bookmarked ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleEmbedded}
                disabled={!hasUrl}
                className="press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[14px] font-semibold text-accent-ink disabled:opacity-40"
              >
                <Icon icon={Play} size="sm" fill="currentColor" strokeWidth={2} /> Open embedded
              </button>
              <div className="flex items-stretch gap-2.5">
                <button
                  type="button"
                  onClick={handleExternal}
                  disabled={!hasUrl}
                  className="press card flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[13px] font-medium text-white/80 disabled:opacity-40"
                >
                  <Icon icon={ExternalLink} size="sm" /> Open in New Tab
                </button>
                <button
                  type="button"
                  onClick={() => onBookmark(source)}
                  disabled={!hasUrl}
                  aria-pressed={bookmarked}
                  aria-label={bookmarked ? 'Remove bookmark' : 'Add bookmark'}
                  className={`press flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-2xl border px-3.5 text-[12.5px] font-medium disabled:opacity-40 ${
                    bookmarked
                      ? 'border-accent/40 bg-accent/15 text-accent'
                      : 'border-white/[0.08] bg-white/[0.04] text-white/70'
                  }`}
                >
                  <Icon icon={Bookmark} size="sm" fill={bookmarked ? 'currentColor' : 'none'} strokeWidth={2} />
                  <span>{bookmarked ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            </>
          )}
          {origin === 'mysites' && savedSite && (onEditSite || onRemoveSite) && (
            <div className="flex items-stretch gap-2.5">
              {onEditSite && (
                <button
                  type="button"
                  onClick={() => {
                    onEditSite(savedSite)
                    onClose()
                  }}
                  className="press card flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[13px] font-medium text-white/80"
                >
                  <Icon icon={Pencil} size="sm" />
                  Edit site
                </button>
              )}
              {onRemoveSite && (
                <button
                  type="button"
                  onClick={handleRemoveSite}
                  aria-live="polite"
                  className={`press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border px-3 text-[12.5px] font-medium transition-colors ${
                    confirmRemove
                      ? 'border-[#f87171]/50 bg-[#f87171]/15 text-[#fecaca]'
                      : 'border-white/[0.08] bg-white/[0.04] text-white/65'
                  }`}
                >
                  <Icon icon={Trash2} size="sm" />
                  {confirmRemove ? 'Tap again to remove' : 'Remove site'}
                </button>
              )}
            </div>
          )}
          {!hasUrl && (
            <p className="pt-1 text-center text-[11px]" style={{ fontFamily: mono, color: '#f87171' }}>
              No valid link is available for this source.
            </p>
          )}
        </div>
      </motion.div>
    </>
  )
}

/**
 * Source detail bottom sheet (mobile) / centered dialog (desktop).
 * Portaled to <body> so it layers above the Vault overlay (z-100) at z-150.
 */
export default function SourceDetailSheet(props: Props) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const { source, origin } = props
  const key = source ? `${origin || 'src'}:${getValidSourceUrl(source) || source.name}` : 'none'

  if (!mounted) return null

  return createPortal(
    <AnimatePresence>
      {source && (
        <div className="fixed inset-0 z-[150] flex items-end md:items-center justify-center md:p-6">
          <SheetContent key={key} {...props} source={source} />
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
