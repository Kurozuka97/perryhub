'use client'
import { useMemo, useState } from 'react'
import Image from 'next/image'
import { getIconCandidates } from '@/lib/site-icon'

interface Props {
  pkg?: string
  name: string
  /** Icon URL from the repo manifest (highest priority after an explicit emoji). */
  iconUrl?: string
  /** Page URL of the source/site — used to derive favicon candidates. */
  url?: string
  /** User-chosen glyph for custom sites; replaces the auto favicon. */
  emoji?: string
  size?: number
  radius?: number
  /** Tint for the fallback tile (CSS colour). Defaults to the UI accent. */
  tint?: string
  /** Foreground colour for the fallback initial. Defaults to the UI accent. */
  fg?: string
  className?: string
}

// Candidate URLs that already failed in this session — remembered so remounting
// cards never re-request dead icons.
const failedIconUrls = new Set<string>()
const FAILED_ICON_LIMIT = 1500

function markIconFailed(url: string) {
  if (failedIconUrls.size >= FAILED_ICON_LIMIT) failedIconUrls.clear()
  failedIconUrls.add(url)
}

/**
 * Site/source icon with a full fallback chain:
 * manifest iconUrl → package-derived icon → Google/DDG favicon → emoji or
 * lettered tile. Tracks failures per candidate so a dead URL never leaves a
 * broken-image glyph in the UI.
 */
export default function SourceIcon({
  pkg,
  name,
  iconUrl,
  url,
  emoji,
  size = 44,
  radius = 12,
  tint = 'rgb(var(--accent-rgb) / 0.14)',
  fg = 'var(--accent)',
  className = '',
}: Props) {
  const candidates = useMemo(
    () => (emoji ? [] : getIconCandidates({ iconUrl, pkg, url })),
    [emoji, iconUrl, pkg, url],
  )
  const candidateKey = `${emoji || ''}|${iconUrl || ''}|${pkg || ''}|${url || ''}`
  const [cursor, setCursor] = useState<{ key: string; index: number }>({ key: candidateKey, index: 0 })

  // Walk past candidates that already failed earlier in this session.
  let index = cursor.key === candidateKey ? cursor.index : 0
  while (index < candidates.length && failedIconUrls.has(candidates[index])) index++
  const current = index < candidates.length ? candidates[index] : null
  const showImage = !!current
  const glyph = !showImage && emoji ? emoji : name.trim().charAt(0).toUpperCase() || '?'

  const handleError = () => {
    if (!current) return
    markIconFailed(current)
    setCursor({ key: candidateKey, index: index + 1 })
  }

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: showImage ? 'var(--surface-2)' : tint,
        border: `1px solid ${showImage ? 'var(--border)' : 'transparent'}`,
      }}
    >
      {showImage ? (
        <Image
          key={current}
          src={current}
          alt=""
          width={size}
          height={size}
          unoptimized
          loading="lazy"
          decoding="async"
          onError={handleError}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <span
          style={{
            fontFamily: emoji ? undefined : 'var(--font-display), sans-serif',
            fontSize: Math.round(size * (emoji ? 0.5 : 0.46)),
            lineHeight: 1,
            color: emoji ? undefined : fg,
          }}
        >
          {glyph}
        </span>
      )}
    </span>
  )
}
