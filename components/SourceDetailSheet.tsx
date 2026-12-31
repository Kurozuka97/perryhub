'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { CustomSite, Source, Tab, TAB_META } from '@/lib/types'
import { getValidSourceUrl, cleanSourceName } from '@/lib/source-utils'
import { hostOfUrl, isHostMarkedExternal } from '@/lib/embed-session'
import {
  checkSourceHealth,
  recheckSourceHealth,
  type SourceHealthStatus,
} from '@/lib/source-health'
import { domainOf, timeAgo } from '@/lib/format'
import { Bookmark, ExternalLink, Pencil, Play, Trash2, X, type LucideIcon } from 'lucide-react'
import { useDialog } from '@/hooks/useDialog'
import Icon from './Icon'
import CoverField from './CoverField'
import Toggle from './Toggle'

export type DetailOrigin = Tab | 'bookmarks' | 'recents' | 'mysites'

interface Props {
  source: Source | null
  origin?: DetailOrigin
  preferExternal?: boolean
  /** Hosts the user chose to always open in a new tab. */
  externalHosts?: string[]
  /** Saves/removes a per-site "always open in a new tab" preference. */
  onSetExternalHost?: (host: string, external: boolean) => void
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
  checking: { dot: '#8FB0FF', text: 'rgba(245,245,247,0.75)', label: 'Checking availability…', hint: 'Probing the source without loading the page.' },
  ok: { dot: '#30D158', text: '#30D158', label: 'Reachable', hint: 'Responded quickly — should open fine.' },
  slow: { dot: '#FF9F0A', text: '#FF9F0A', label: 'Slow response', hint: 'The site is taking a while to answer.' },
  blocked: { dot: '#FFD60A', text: '#FFD60A', label: 'Blocks embedding', hint: 'Use Open in New Tab to visit it directly.' },
  dead: { dot: '#FF453A', text: '#FF453A', label: 'Unreachable right now', hint: 'The site did not respond — it may be down.' },
}

const mono = 'var(--font-mono), monospace'

function MetaChip({
  children,
  color,
  tint,
}: {
  children: React.ReactNode
  color?: string
  tint?: string
}) {
  return (
    <span
      className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
      style={
        color
          ? { color, background: tint || `${color}1a`, borderColor: `${color}40` }
          : { color: 'rgba(245,245,247,0.65)', background: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.08)' }
      }
    >
      {children}
    </span>
  )
}

function SecondaryAction({
  icon,
  label,
  ariaLabel,
  onClick,
  active = false,
  danger = false,
  disabled = false,
  pressed,
  fill = false,
  live = false,
}: {
  icon: LucideIcon
  label: string
  ariaLabel?: string
  onClick: () => void
  active?: boolean
  danger?: boolean
  disabled?: boolean
  pressed?: boolean
  fill?: boolean
  live?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      aria-live={live ? 'polite' : undefined}
      className="press group flex min-h-[68px] w-[76px] flex-col items-center gap-1.5 rounded-2xl outline-offset-2 disabled:opacity-40"
    >
      <span
        aria-hidden="true"
        className="glass flex h-12 w-12 items-center justify-center rounded-full border border-white/[0.1] text-white/85 transition-colors group-hover:bg-white/[0.1]"
        style={
          danger
            ? { borderColor: 'rgba(255,69,58,0.5)', background: 'rgba(255,69,58,0.16)', color: '#FF8A80' }
            : active
              ? { borderColor: 'rgb(var(--accent-rgb) / 0.5)', background: 'rgb(var(--accent-rgb) / 0.16)', color: 'var(--accent)' }
              : undefined
        }
      >
        <Icon icon={icon} size="md" fill={fill ? 'currentColor' : 'none'} strokeWidth={fill ? 2 : undefined} />
      </span>
      <span className="text-center text-[11px] font-medium leading-[1.2] text-white/60">{label}</span>
    </button>
  )
}

function SheetContent({
  source,
  origin,
  preferExternal,
  externalHosts,
  onSetExternalHost,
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

  const host = hasUrl ? hostOfUrl(url) : ''
  const siteExternal = isHostMarkedExternal(externalHosts, url)
  const primaryExternal = !!preferExternal || siteExternal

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
        className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[32px] border-t border-white/[0.09] bg-[var(--surface-solid)] shadow-tv-lg outline-none md:max-w-md md:rounded-[32px] md:border"
      >
        {/* Full-bleed Cover Field hero */}
        <div className="relative shrink-0">
          <CoverField
            name={name}
            url={hasUrl ? url : undefined}
            pkg={source.pkg}
            iconUrl={source.iconUrl}
            emoji={source.emoji}
            aspect="wide"
            className="rounded-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
            style={{ background: 'linear-gradient(to top, var(--surface-solid) 8%, transparent)' }}
          />
          <div aria-hidden="true" className="absolute left-1/2 top-2.5 z-20 flex -translate-x-1/2 md:hidden">
            <div className="h-1 w-10 rounded-full bg-white/40" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="press glass absolute right-3 top-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.14] text-white/85 hover:text-white"
          >
            <Icon icon={X} size="sm" />
          </button>
        </div>

        {/* Scrollable body */}
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1"
          style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
        >
          <h2 className="break-words text-[22px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
            {name}
          </h2>
          <p className="mt-1 truncate text-[12px] text-white/45" style={{ fontFamily: mono }}>
            {domain}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {meta && <MetaChip color={meta.color}>{meta.label}</MetaChip>}
            {lang && <MetaChip>{lang}</MetaChip>}
            {source.version && <MetaChip>v{source.version}</MetaChip>}
            {source.nsfw ? <MetaChip color="#FFB86B">18+</MetaChip> : null}
          </div>

          {/* Availability */}
          <div className="glass-row mt-4 flex items-center gap-3 rounded-[18px] px-4 py-3">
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
              <p className="text-[11.5px] font-medium text-white/40">Availability</p>
              <p className="mt-0.5 truncate text-[13.5px] font-semibold" style={{ color: b.text }} aria-live="polite">
                {b.label}
              </p>
              <p className="truncate text-[11.5px] text-white/35">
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
                className="btn-glass press-sm min-h-[40px] shrink-0 px-3.5 text-[12px]"
              >
                Recheck
              </button>
            )}
          </div>

          {/* Description */}
          <p className="mt-4 text-[13.5px] leading-relaxed text-white/55">{description}</p>

          {/* Per-site embedding preference */}
          {hasUrl && host && onSetExternalHost && (
            <div className="glass-row mt-4 overflow-hidden rounded-[18px]">
              <Toggle
                enabled={siteExternal}
                onToggle={() => onSetExternalHost(host, !siteExternal)}
                label="Always open in new tab"
                description={`Skip the embedded view for ${domain} on this profile`}
              />
            </div>
          )}

          {/* Progress note — only for entries on the Up Next shelf */}
          {origin === 'recents' && onSaveRecentNote && hasUrl && (
            <form
              className="glass-row mt-4 rounded-[18px] p-3.5"
              onSubmit={(e) => {
                e.preventDefault()
                void handleSaveNote()
              }}
            >
              <label
                htmlFor="recent-progress-note"
                className="block px-0.5 text-[12px] font-medium text-white/45"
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
                  className="min-h-[44px] min-w-0 flex-1 rounded-full border border-white/[0.08] bg-white/[0.05] px-4 text-[16px] text-[#F5F5F7] outline-none placeholder:text-white/25 focus:border-accent/55"
                />
                <button
                  type="submit"
                  disabled={noteState === 'saving'}
                  className="btn-primary press-sm min-h-[44px] shrink-0 px-5 text-[13.5px] disabled:opacity-60"
                >
                  {noteState === 'saving' ? 'Saving…' : noteState === 'saved' ? 'Saved' : 'Save'}
                </button>
              </div>
              <p className="mt-1.5 px-0.5 text-[11.5px] leading-snug text-white/35" aria-live="polite">
                {noteState === 'error'
                  ? 'Could not save the note — try again.'
                  : 'Shown on your Up Next shelf so you know where you left off.'}
              </p>
            </form>
          )}

          {/* Actions: white primary capsule + circular glass secondaries */}
          <div className="mt-5 space-y-3">
            <button
              type="button"
              onClick={primaryExternal ? handleExternal : handleEmbedded}
              disabled={!hasUrl}
              className="btn-primary press w-full disabled:opacity-40"
            >
              {primaryExternal ? (
                <>
                  <Icon icon={ExternalLink} size="sm" /> Open in New Tab
                </>
              ) : (
                <>
                  <Icon icon={Play} size="sm" fill="currentColor" strokeWidth={2} /> Open embedded
                </>
              )}
            </button>

            <div className="flex items-start justify-center gap-4">
              {primaryExternal ? (
                <SecondaryAction
                  icon={Play}
                  label="Embedded"
                  ariaLabel="Open embedded"
                  fill
                  onClick={handleEmbedded}
                  disabled={!hasUrl}
                />
              ) : (
                <SecondaryAction
                  icon={ExternalLink}
                  label="New tab"
                  ariaLabel="Open in New Tab"
                  onClick={handleExternal}
                  disabled={!hasUrl}
                />
              )}
              <SecondaryAction
                icon={Bookmark}
                label={bookmarked ? 'Saved' : 'Save'}
                onClick={() => onBookmark(source)}
                disabled={!hasUrl}
                pressed={bookmarked}
                active={bookmarked}
                fill={bookmarked}
              />
              {origin === 'mysites' && savedSite && onEditSite && (
                <SecondaryAction
                  icon={Pencil}
                  label="Edit site"
                  onClick={() => {
                    onEditSite(savedSite)
                    onClose()
                  }}
                />
              )}
              {origin === 'mysites' && savedSite && onRemoveSite && (
                <SecondaryAction
                  icon={Trash2}
                  label={confirmRemove ? 'Tap again to remove' : 'Remove site'}
                  onClick={handleRemoveSite}
                  danger={confirmRemove}
                  live
                />
              )}
            </div>

            {!hasUrl && (
              <p className="pt-1 text-center text-[11.5px]" style={{ fontFamily: mono, color: '#FF6961' }}>
                No valid link is available for this source.
              </p>
            )}
          </div>
        </div>
      </motion.div>
    </>
  )
}

/**
 * Source detail bottom sheet (mobile) / centered dialog (desktop).
 * Portaled to <body> so it layers above the app shell and dock at z-150.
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
        <div className="fixed inset-0 z-[150] flex items-end justify-center md:items-center md:p-6">
          <SheetContent key={key} {...props} source={source} />
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
