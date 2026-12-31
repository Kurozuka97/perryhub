'use client'
import { ArrowLeft, ArrowRight, Check, RotateCw, Share2 } from 'lucide-react'
import Icon from './Icon'

interface Props {
  /** Current upstream page shown in the frame (host + path when available). */
  label: string
  /** Full upstream URL, used as the hover title. */
  title?: string
  canGoBack: boolean
  canGoForward: boolean
  /** False for direct cross-origin frames where history cannot be tracked. */
  historyAvailable: boolean
  /** Briefly swaps the share glyph for a check after copying the link. */
  shared: boolean
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onShare: () => void
}

const buttonClass =
  'press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white disabled:pointer-events-none disabled:opacity-30'

/** Slim browser-style toolbar shown above an embedded source. */
export default function EmbedToolbar({
  label,
  title,
  canGoBack,
  canGoForward,
  historyAvailable,
  shared,
  onBack,
  onForward,
  onReload,
  onShare,
}: Props) {
  const historyHint = historyAvailable ? undefined : 'History is only tracked for proxied pages'

  return (
    <div className="embed-toolbar shrink-0 border-b border-white/[0.07]">
      <div className="mx-auto flex h-12 w-full max-w-7xl items-center gap-1 px-2.5 md:px-6">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          aria-label="Back"
          title={canGoBack ? 'Back' : historyHint || 'Back'}
          className={buttonClass}
        >
          <Icon icon={ArrowLeft} size="sm" />
        </button>
        <button
          type="button"
          onClick={onForward}
          disabled={!canGoForward}
          aria-label="Forward"
          title={canGoForward ? 'Forward' : historyHint || 'Forward'}
          className={buttonClass}
        >
          <Icon icon={ArrowRight} size="sm" />
        </button>
        <button
          type="button"
          onClick={onReload}
          aria-label="Reload embedded page"
          title="Reload"
          className={buttonClass}
        >
          <Icon icon={RotateCw} size="sm" />
        </button>

        <span
          className="min-w-0 flex-1 truncate px-1.5 text-center text-[12px] font-medium text-white/45"
          title={title || label}
          style={{ fontFamily: 'var(--font-mono), monospace' }}
        >
          {label}
        </span>

        <button
          type="button"
          onClick={onShare}
          aria-label={shared ? 'Link copied' : 'Share embedded view'}
          title={shared ? 'Link copied' : 'Share this page'}
          className={`${buttonClass} ${shared ? 'text-accent' : ''}`}
        >
          <Icon icon={shared ? Check : Share2} size="sm" />
        </button>
      </div>
    </div>
  )
}
