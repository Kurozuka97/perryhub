'use client'
import { hostnameOf, coverPaletteFor } from '@/lib/site-icon'
import SourceIcon from './SourceIcon'

interface Props {
  name: string
  url?: string
  pkg?: string
  iconUrl?: string
  emoji?: string
  /** 2:3 poster card, 16:9 wide card or the responsive hero banner. */
  aspect?: 'poster' | 'wide' | 'hero'
  className?: string
  /** Overlay content (badges, titles, play controls). */
  children?: React.ReactNode
}

const ASPECT_CLASS: Record<NonNullable<Props['aspect']>, string> = {
  poster: 'aspect-[2/3]',
  wide: 'aspect-video',
  hero: 'aspect-[16/10] md:aspect-[21/9]',
}

/** Inset for the sharp icon art so it sits just inside each field shape. */
const ASPECT_PADDING: Record<NonNullable<Props['aspect']>, string> = {
  poster: '6%',
  wide: '8%',
  hero: '9%',
}

/** Favicons render in a frosted tile sized to the shorter field dimension. */
const ASPECT_FAVICON_STYLE: Record<NonNullable<Props['aspect']>, React.CSSProperties> = {
  poster: { width: '62%' },
  wide: { height: '66%' },
  hero: { height: '58%' },
}

/** Landscape fields carry title overlays at the bottom, so glyphs sit up top. */
const ASPECT_GLYPH_PLACEMENT: Record<NonNullable<Props['aspect']>, 'center' | 'top'> = {
  poster: 'center',
  wide: 'top',
  hero: 'top',
}

/**
 * Cover Field artwork: a deterministic three-stop gradient and soft glow
 * derived from the source hostname, with the real source art filling the
 * surface (sharp icon over a blurred colour wash) or a large emoji/monogram
 * fallback. No poster APIs or external art.
 */
export default function CoverField({
  name,
  url,
  pkg,
  iconUrl,
  emoji,
  aspect = 'poster',
  className = '',
  children,
}: Props) {
  const seed = hostnameOf(url) || name
  const palette = coverPaletteFor(seed)

  return (
    <div
      className={`cover-field ${ASPECT_CLASS[aspect]} ${className}`}
      style={{
        background: `linear-gradient(150deg, ${palette.from} 0%, ${palette.via} 48%, ${palette.to} 100%)`,
        borderRadius: 'inherit',
      }}
    >
      {/* Soft palette glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[42%] h-[78%] w-[78%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: `radial-gradient(circle, ${palette.glow}66 0%, ${palette.glow}22 42%, transparent 70%)`,
          filter: 'blur(14px)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[22%] -right-[18%] h-[58%] w-[58%] rounded-full opacity-50"
        style={{
          background: `radial-gradient(circle, ${palette.glow}3d 0%, transparent 68%)`,
          filter: 'blur(18px)',
        }}
      />

      {/* Full-bleed source art */}
      <SourceIcon
        pkg={pkg}
        iconUrl={iconUrl}
        url={url}
        emoji={emoji}
        name={name}
        fill
        fillPadding={ASPECT_PADDING[aspect]}
        fillFaviconStyle={ASPECT_FAVICON_STYLE[aspect]}
        fillGlyphPlacement={ASPECT_GLYPH_PLACEMENT[aspect]}
      />

      {children ? <div className="absolute inset-0 z-20">{children}</div> : null}
    </div>
  )
}
