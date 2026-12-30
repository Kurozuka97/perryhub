'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { CustomSite } from '@/lib/types'
import {
  MAX_CUSTOM_SITE_EMOJI_UNITS,
  MAX_CUSTOM_SITE_NAME,
  buildCustomSite,
  normalizeCustomSiteUrl,
  sanitizeSiteEmoji,
} from '@/lib/custom-sites'
import { SITE_ICON_SIZES } from '@/lib/site-icon'
import { useDialog } from '@/hooks/useDialog'
import Icon from './Icon'
import Toggle from './Toggle'
import SourceIcon from './SourceIcon'

interface Props {
  /** Existing site when editing; null when adding a new one. */
  site: CustomSite | null
  existing: CustomSite[]
  onClose: () => void
  /** Receives the complete next list; the parent persists and closes the dialog. */
  onSave: (next: CustomSite[]) => void | Promise<void>
}

const PREVIEW_MODES = [
  { value: 'favicon', label: 'Favicon' },
  { value: 'emoji', label: 'Emoji' },
  { value: 'letter', label: 'Letter' },
] as const
type PreviewMode = (typeof PREVIEW_MODES)[number]['value']

/** Quick-pick glyphs covering the common kinds of sites people save. */
const EMOJI_PALETTE = ['🔖', '📚', '🎬', '📺', '🌐', '⭐', '🔥', '🎵', '📖', '📰', '🎮', '🛒']

function DialogContent({ site, existing, onClose, onSave }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialog(true, onClose, dialogRef)

  const [name, setName] = useState(site?.name || '')
  const [url, setUrl] = useState(site?.url || '')
  const [emoji, setEmoji] = useState(site?.emoji || '')
  const [previewMode, setPreviewMode] = useState<PreviewMode>(site?.emoji ? 'emoji' : 'favicon')
  const [nsfw, setNsfw] = useState(!!site?.nsfw)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const previewUrl = normalizeCustomSiteUrl(url) || undefined
  const previewEmoji = sanitizeSiteEmoji(emoji)
  const previewHost = (() => {
    if (!previewUrl) return ''
    try {
      return new URL(previewUrl).hostname.replace(/^www\./i, '')
    } catch {
      return ''
    }
  })()
  const previewName = name.trim() || previewHost || 'Site'

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const result = buildCustomSite({ name, url, emoji, nsfw }, existing, site)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError('')
    setSaving(true)
    try {
      const next = site
        ? existing.map((item) => (item.id === site.id ? result.site : item))
        : [result.site, ...existing]
      await onSave(next)
    } catch {
      setError('Could not save the site — try again')
      setSaving(false)
    }
  }

  const inputClass =
    'min-h-[50px] rounded-[16px] border border-white/[0.1] bg-white/[0.06] px-4 text-[16px] text-[#F5F5F7] outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 focus:bg-white/[0.08]'

  const labelClass = 'mb-1.5 block px-1 text-[12.5px] font-medium text-white/50'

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
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={site ? 'Edit site' : 'Add site'}
        tabIndex={-1}
        initial={{ opacity: 0, y: 48, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 36, scale: 0.98 }}
        transition={{ type: 'spring', damping: 32, stiffness: 380 }}
        className="relative max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[32px] border-t border-white/[0.09] bg-[var(--surface-solid)] shadow-tv-lg outline-none md:max-w-md md:rounded-[32px] md:border"
        style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}
      >
        <div aria-hidden="true" className="flex justify-center pb-1 pt-2.5 md:hidden">
          <div className="h-1 w-10 rounded-full bg-white/30" />
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="press glass absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.12] text-white/80 hover:text-white"
        >
          <Icon icon={X} size="sm" />
        </button>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="px-5 pt-3">
            <div className="flex items-center gap-4 pr-12">
              <SourceIcon
                name={previewName}
                url={previewUrl}
                emoji={previewMode === 'emoji' ? previewEmoji || '🔖' : undefined}
                preferMonogram={previewMode === 'letter'}
                size={SITE_ICON_SIZES.hero}
              />
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-white/40">My Sites</p>
                <h2 className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
                  {site ? 'Edit site' : 'Add site'}
                </h2>
              </div>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-white/50">
              Save any website you use — it appears in the Library, on Home and in search. Sites sync with your account and backups.
            </p>
          </div>

          <div className="mt-4 space-y-3.5 px-5">
            <div>
              <label htmlFor="site-url" className={labelClass}>
                Website address
              </label>
              <input
                id="site-url"
                type="text"
                inputMode="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  if (error) setError('')
                }}
                placeholder="mangadex.org"
                maxLength={2048}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="next"
                aria-invalid={!!error}
                aria-describedby={error ? 'site-form-error' : undefined}
                className={`${inputClass} w-full`}
              />
              <p className="mt-1.5 px-1 text-[12px] leading-snug text-white/40">
                https:// is added automatically. Public http(s) sites only.
              </p>
            </div>

            <div>
              <label htmlFor="site-name" className={labelClass}>
                Name
              </label>
              <input
                id="site-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. My manga reader"
                maxLength={MAX_CUSTOM_SITE_NAME}
                autoCapitalize="words"
                autoComplete="off"
                enterKeyHint="next"
                className={`${inputClass} w-full`}
              />
            </div>

            <div>
              <label htmlFor="site-emoji" className={labelClass}>
                Icon emoji (optional)
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="site-emoji"
                  type="text"
                  value={emoji}
                  onChange={(e) => {
                    setEmoji(e.target.value)
                    if (e.target.value.trim()) setPreviewMode('emoji')
                  }}
                  placeholder="🔖"
                  maxLength={MAX_CUSTOM_SITE_EMOJI_UNITS}
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  enterKeyHint="done"
                  className={`${inputClass} w-[104px] shrink-0 px-2 text-center`}
                />
                <p className="min-w-0 flex-1 text-[12px] leading-snug text-white/40">
                  Shown instead of the auto favicon. Leave empty to use the site&apos;s real icon.
                </p>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Quick emoji picks">
                {EMOJI_PALETTE.map((glyph) => {
                  const active = previewEmoji === glyph
                  return (
                    <button
                      key={glyph}
                      type="button"
                      onClick={() => {
                        setEmoji(glyph)
                        setPreviewMode('emoji')
                      }}
                      aria-label={`Use ${glyph} as the site icon`}
                      aria-pressed={active}
                      className={`press-sm flex h-11 w-11 items-center justify-center rounded-[14px] border text-[19px] leading-none transition-colors ${
                        active
                          ? 'border-accent/60 bg-accent/15'
                          : 'border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.09]'
                      }`}
                    >
                      <span aria-hidden="true">{glyph}</span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                <span className="px-1 text-[12.5px] font-medium text-white/50">Preview</span>
                <div
                  role="group"
                  aria-label="Icon preview mode"
                  className="glass flex gap-1 rounded-full border border-white/[0.08] p-1"
                >
                  {PREVIEW_MODES.map((option) => {
                    const active = previewMode === option.value
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setPreviewMode(option.value)}
                        aria-pressed={active}
                        className={`press-sm min-h-[38px] rounded-full px-3.5 text-[12.5px] font-medium transition-colors ${
                          active
                            ? 'bg-white text-[#08080a]'
                            : 'text-white/55 hover:text-white'
                        }`}
                      >
                        {option.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="glass-row rounded-[18px]">
              <Toggle
                enabled={nsfw}
                onToggle={() => setNsfw((value) => !value)}
                label="Mark as 18+"
                description="Hidden while “Show 18+ sources” is off"
              />
            </div>

            {error ? (
              <p
                id="site-form-error"
                role="alert"
                className="rounded-[16px] border border-[#FF453A]/25 bg-[#FF453A]/10 px-4 py-3 text-[13px] font-medium leading-snug text-[#FFB4AE]"
              >
                {error}
              </p>
            ) : null}
          </div>

          <div className="mt-5 flex flex-col gap-2.5 px-5">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary press w-full text-[15px] disabled:opacity-60"
            >
              {saving ? 'Saving…' : site ? 'Save changes' : 'Add site'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-glass press w-full text-[14px]"
            >
              Cancel
            </button>
          </div>
        </form>
      </motion.div>
    </>
  )
}

/**
 * Add / edit dialog for “My Sites”. Portaled to <body> so it layers above the
 * Vault (z-100) and the detail sheet (z-150).
 */
export default function CustomSiteDialog(props: Props) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null
  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[210] flex items-end justify-center md:items-center md:p-6">
        <DialogContent {...props} />
      </div>
    </AnimatePresence>,
    document.body,
  )
}
