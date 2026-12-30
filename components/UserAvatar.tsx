'use client'
import { UserRound } from 'lucide-react'
import { resolveAvatar } from '@/lib/avatar'
import BrandMark from './BrandMark'
import Icon from './Icon'

interface Props {
  avatar?: string | null
  /** Signed-in account → the default look is the Perry brand mark. */
  isUser?: boolean
  /** Rendered edge length in px. */
  size?: number
  /** Corner style for preset/uploaded icons (default and brand marks keep their own shape). */
  shape?: 'circle' | 'tile'
  className?: string
}

/**
 * Single renderer for the user's profile icon: an uploaded photo, a built-in
 * gradient preset, or the default look (Perry mark for accounts, a folded
 * glass tile with the user glyph for guests). Decorative — the parent control
 * owns the accessible label.
 */
export default function UserAvatar({
  avatar,
  isUser = false,
  size = 44,
  shape = 'circle',
  className = '',
}: Props) {
  const resolved = resolveAvatar(avatar)
  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-[30%]'

  if (resolved.kind === 'image') {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex shrink-0 overflow-hidden border border-white/[0.14] bg-white/[0.06] ${radiusClass} ${className}`}
        style={{ width: size, height: size }}
      >
        {/* Uploaded icons are inlined data URLs; next/image cannot optimise them. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={resolved.src}
          alt=""
          width={size}
          height={size}
          draggable={false}
          decoding="async"
          className="h-full w-full object-cover"
        />
      </span>
    )
  }

  if (resolved.kind === 'preset') {
    const preset = resolved.preset
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-white/[0.14] ${radiusClass} ${className}`}
        style={{
          width: size,
          height: size,
          background: `linear-gradient(140deg, ${preset.from}, ${preset.to})`,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 8px 20px rgba(0,0,0,0.3)',
        }}
      >
        <span aria-hidden="true" className="leading-none" style={{ fontSize: Math.round(size * 0.52) }}>
          {preset.glyph}
        </span>
      </span>
    )
  }

  if (isUser) return <BrandMark size={size} className={className} />

  return (
    <span
      aria-hidden="true"
      className={`glass inline-flex shrink-0 items-center justify-center border border-white/[0.09] text-white/60 ${radiusClass} ${className}`}
      style={{ width: size, height: size }}
    >
      <Icon icon={UserRound} size={size >= 48 ? 'xl' : 'md'} />
    </span>
  )
}
