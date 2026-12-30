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
  /**
   * Cover Field mode: fill the parent edge-to-edge with the icon art (sharp
   * logo over a blurred colour wash) or a large glyph fallback instead of a
   * fixed-size tile. `size` is ignored for layout in this mode.
   */
  fill?: boolean
  /** Inset around the sharp art in fill mode, as a CSS percentage of width. */
  fillPadding?: string
  /** Square frame dimensions for favicons in fill mode (portrait vs landscape). */
  fillFaviconStyle?: React.CSSProperties
  /** Where the glyph fallback sits in fill mode — top keeps overlays clear. */
  fillGlyphPlacement?: 'center' | 'top'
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
 * manifest iconUrl (+ dead-repo mirrors) → package-derived icon → Google S2
 * favicon (16px "missing" responses are skipped) → emoji or a deterministic
 * two-letter monogram. Favicons are contained with an inset, low-resolution
 * favicons fall through the chain, and tile radius scales with size so every
 * surface shares the same geometry.
 */
export default function SourceIcon({
  pkg,
  name,
  iconUrl,
  url,
  emoji,
  preferMonogram = false,
  size = 44,
  fill = false,
  fillPadding = '7%',
  fillFaviconStyle,
  fillGlyphPlacement = 'center',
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

  if (fill) {
    // Cover Field artwork: the resolved icon fills the surface. Source art keeps
    // its full detail as a large sharp layer; a blurred copy washes the whole
    // field in the icon's colours. Favicons are small, so they sit in a large
    // frosted tile instead of being stretched across the whole card.
    return (
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 block overflow-hidden ${className}`}
        style={{ borderRadius: 'inherit' }}
      >
        {showImage && !favicon ? (
          <Image
            key={`wash-${current}`}
            src={current as string}
            alt=""
            width={64}
            height={64}
            unoptimized
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full scale-[1.45] object-cover opacity-65"
            style={{ filter: 'blur(28px) saturate(1.45)' }}
          />
        ) : null}

        {showImage ? (
          favicon ? (
            <span className="absolute inset-0 z-10 flex items-center justify-center">
              <span
                className="relative flex aspect-square items-center justify-center overflow-hidden rounded-[26%] border border-white/[0.16] bg-white/[0.1] shadow-[0_18px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)]"
                style={{
                  ...(fillFaviconStyle ?? { width: '62%' }),
                  WebkitBackdropFilter: 'blur(20px)',
                  backdropFilter: 'blur(20px)',
                }}
              >
                <Image
                  key={current as string}
                  src={current as string}
                  alt=""
                  width={128}
                  height={128}
                  unoptimized
                  loading="lazy"
                  decoding="async"
                  onError={skipCurrent}
                  onLoad={(event) => handleLoad(event.currentTarget.naturalWidth)}
                  className="h-full w-full object-contain p-[17%]"
                  style={{ filter: 'drop-shadow(0 5px 12px rgba(0,0,0,0.28))' }}
                />
              </span>
            </span>
          ) : (
            <span
              className="absolute inset-0 z-10 flex items-center justify-center"
              style={{ padding: fillPadding }}
            >
              <Image
                key={current as string}
                src={current as string}
                alt=""
                width={512}
                height={512}
                unoptimized
                loading="lazy"
                decoding="async"
                onError={skipCurrent}
                onLoad={(event) => handleLoad(event.currentTarget.naturalWidth)}
                className="h-full w-full min-h-0 min-w-0 object-contain"
                style={{ filter: 'drop-shadow(0 16px 30px rgba(0,0,0,0.42))' }}
              />
            </span>
          )
        ) : (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 z-10 block h-full w-full"
            focusable="false"
          >
            <text
              x="50"
              y={fillGlyphPlacement === 'top' ? (emoji ? 36 : 35) : emoji ? 52 : 53}
              textAnchor="middle"
              dominantBaseline="central"
              style={{
                fontFamily: emoji ? undefined : 'var(--font-body), sans-serif',
                fontWeight: emoji ? undefined : 700,
                fontSize: emoji ? (fillGlyphPlacement === 'top' ? 30 : 42) : glyph.length > 1 ? (fillGlyphPlacement === 'top' ? 32 : 34) : 42,
                letterSpacing: emoji ? undefined : '-0.03em',
                fill: emoji ? undefined : palette.foreground,
              }}
            >
              {glyph}
            </text>
          </svg>
        )}
      </span>
    )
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
