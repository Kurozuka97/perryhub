'use client'
import { useMemo, useState } from 'react'
import Image from 'next/image'
import {
  getIconCandidates,
  hostnameOf,
  isFaviconUrl,
  isLowResolutionIcon,
  monogramFor,
  monogramPaletteFor,
  siteIconRadius,
} from '@/lib/site-icon'

interface Props {
  pkg?: string
  name: string
  /** Icon URL from the repo manifest (highest priority after an explicit emoji). */
  iconUrl?: string
  /** Page URL of the source/site — used to derive favicon candidates. */
  url?: string
  /** User-chosen glyph for custom sites; replaces the auto favicon. */
  emoji?: string
  /** Skip favicon/package art and render the letter monogram (dialog preview). */
  preferMonogram?: boolean
  size?: number
  className?: string
}

// Candidate URLs that already failed or were too low-res in this session —
// remembered so remounting cards never re-request dead icons.
const skippedIconUrls = new Set<string>()
const SKIPPED_ICON_LIMIT = 1500

function skipIconUrl(url: string) {
  if (skippedIconUrls.size >= SKIPPED_ICON_LIMIT) skippedIconUrls.clear()
  skippedIconUrls.add(url)
}

// Favicons sit edge-to-edge, so inset them ~18% instead of cropping; manifest
// and package art is square and fills the tile.
const FAVICON_INSET_RATIO = 0.18

/**
 * Site/source icon tile (v2):
 * manifest iconUrl → package-derived icon → Google/DDG favicon → emoji or a
 * deterministic two-letter monogram. Favicons are contained with an inset,
 * low-resolution favicons fall through the chain, and tile radius scales with
 * size so every surface shares the same geometry.
 */
export default function SourceIcon({
  pkg,
  name,
  iconUrl,
  url,
  emoji,
  preferMonogram = false,
  size = 44,
  className = '',
}: Props) {
  const candidates = useMemo(
    () => (emoji || preferMonogram ? [] : getIconCandidates({ iconUrl, pkg, url })),
    [emoji, preferMonogram, iconUrl, pkg, url],
  )
  const candidateKey = `${emoji || ''}|${preferMonogram ? '1' : '0'}|${iconUrl || ''}|${pkg || ''}|${url || ''}`
  const [cursor, setCursor] = useState<{ key: string; index: number }>({ key: candidateKey, index: 0 })

  // Walk past candidates that already failed or were low-res earlier in this session.
  let index = cursor.key === candidateKey ? cursor.index : 0
  while (index < candidates.length && skippedIconUrls.has(candidates[index])) index++
  const current = index < candidates.length ? candidates[index] : null
  const showImage = !!current

  const palette = monogramPaletteFor(hostnameOf(url) || name)
  const glyph = emoji || monogramFor(name)
  const favicon = current ? isFaviconUrl(current) : false
  const radius = siteIconRadius(size)

  const skipCurrent = () => {
    if (!current) return
    skipIconUrl(current)
    setCursor({ key: candidateKey, index: index + 1 })
  }

  const handleLoad = (naturalWidth: number) => {
    if (isLowResolutionIcon(naturalWidth)) skipCurrent()
  }

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: showImage ? 'rgba(255,255,255,0.08)' : palette.background,
        border: showImage
          ? '1px solid var(--tile-border, var(--border))'
          : `1px solid ${palette.foreground}38`,
        boxShadow: '0 10px 26px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.12)',
        WebkitBackdropFilter: 'blur(12px)',
        backdropFilter: 'blur(12px)',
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
          onError={skipCurrent}
          onLoad={(event) => handleLoad(event.currentTarget.naturalWidth)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: favicon ? 'contain' : 'cover',
            padding: favicon ? Math.round(size * FAVICON_INSET_RATIO) : undefined,
          }}
        />
      ) : (
        <span
          style={{
            fontFamily: emoji ? undefined : 'var(--font-body), sans-serif',
            fontWeight: emoji ? undefined : 700,
            fontSize: Math.round(size * (emoji ? 0.5 : (glyph.length > 1 ? 0.36 : 0.46))),
            lineHeight: 1,
            letterSpacing: emoji ? undefined : '-0.02em',
            color: emoji ? undefined : palette.foreground,
          }}
        >
          {glyph}
        </span>
      )}
    </span>
  )
}
