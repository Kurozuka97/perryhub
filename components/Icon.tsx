'use client'
import type { LucideIcon, LucideProps } from 'lucide-react'

/** Fixed UI icon ladder — use these tokens instead of arbitrary pixel sizes. */
export const ICON_PX = {
  xs: 12,
  sm: 14,
  md: 18,
  lg: 22,
  xl: 26,
} as const

export type IconSize = keyof typeof ICON_PX

interface Props extends Omit<LucideProps, 'size' | 'strokeWidth' | 'ref'> {
  icon: LucideIcon
  size?: IconSize
  /** Defaults to 1.8, or 2.1 below 16px so tiny glyphs stay readable. */
  strokeWidth?: number
}

/**
 * Shared Lucide wrapper: one 24×24 grid, round caps/joins, fixed size tokens
 * and a 1.8 default stroke (2.1 for xs/sm). Inherits `currentColor`.
 */
export default function Icon({
  icon: Glyph,
  size = 'md',
  strokeWidth,
  className = '',
  ...rest
}: Props) {
  const px = ICON_PX[size]
  return (
    <Glyph
      size={px}
      strokeWidth={strokeWidth ?? (px < 16 ? 2.1 : 1.8)}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
      focusable="false"
      {...rest}
    />
  )
}
