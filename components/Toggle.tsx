'use client'

interface Props {
  enabled: boolean
  onToggle: () => void
  label: string
  description?: string
}

/** iOS-style switch row: the whole 52px row is the tap target. */
export default function Toggle({ enabled, onToggle, label, description }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      className="press-sm flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-4 bg-transparent px-4 py-3 text-left outline-offset-[-2px]"
    >
      <span className="flex min-w-0 flex-col">
        <span className="text-[14px] font-medium leading-snug text-white/90">{label}</span>
        {description && (
          <span className="mt-0.5 text-[11.5px] leading-snug text-white/45">{description}</span>
        )}
      </span>

      <span
        aria-hidden="true"
        className="relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200"
        style={{ background: enabled ? 'var(--accent)' : 'rgba(255,255,255,0.16)' }}
      >
        <span
          className="absolute top-[3px] h-6 w-6 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-transform duration-200"
          style={{ transform: enabled ? 'translateX(23px)' : 'translateX(3px)' }}
        />
      </span>
    </button>
  )
}
