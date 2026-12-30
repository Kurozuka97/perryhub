interface Props {
  size?: number
  className?: string
}

/**
 * Perry Hub channel-bug mark: a white P inside a Perry Blue squircle.
 * Used for the app icon, PWA/splash art, nav lockup, avatar and media watermark.
 */
export default function BrandMark({ size = 32, className = '' }: Props) {
  return (
    <span
      aria-hidden="true"
      className={`brand-mark ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(7, Math.round(size * 0.29)),
      }}
    >
      <span className="brand-mark-glyph" style={{ fontSize: Math.round(size * 0.62) }}>
        P
      </span>
    </span>
  )
}
