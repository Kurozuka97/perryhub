'use client'
import { useState } from 'react'
import Image from 'next/image'

/** Keiyoushi extension icon URL derived from an extension package id. */
export function getSourceIconUrl(pkg?: string): string | null {
  return pkg ? `https://raw.githubusercontent.com/keiyoushi/extensions/repo/icon/${pkg}.png` : null
}

interface Props {
  pkg?: string
  name: string
  size?: number
  radius?: number
  /** Tint for the fallback tile (CSS colour). Defaults to the UI accent. */
  tint?: string
  /** Foreground colour for the fallback initial. Defaults to the UI accent. */
  fg?: string
  className?: string
}

/**
 * Extension icon with a lettered fallback tile. Tracks its own load failure
 * so a dead GitHub icon never leaves a broken-image glyph in the UI.
 */
export default function SourceIcon({
  pkg,
  name,
  size = 44,
  radius = 12,
  tint = 'rgb(var(--accent-rgb) / 0.14)',
  fg = 'var(--accent)',
  className = '',
}: Props) {
  const [failed, setFailed] = useState(false)
  const iconUrl = getSourceIconUrl(pkg)
  const showImage = !!iconUrl && !failed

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
          src={iconUrl}
          alt=""
          width={size}
          height={size}
          unoptimized
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <span
          style={{
            fontFamily: 'var(--font-display), sans-serif',
            fontSize: Math.round(size * 0.46),
            lineHeight: 1,
            color: fg,
          }}
        >
          {name.trim().charAt(0).toUpperCase() || '?'}
        </span>
      )}
    </span>
  )
}
