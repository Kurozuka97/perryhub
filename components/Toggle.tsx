'use client'

interface Props {
  enabled: boolean
  onToggle: () => void
  label: string
  description?: string
}

export default function Toggle({ enabled, onToggle, label, description }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      className="w-full min-h-[48px] flex items-center justify-between gap-3 p-3 rounded-sm border border-white/5 hover:border-white/10 active:bg-white/5 transition-colors group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9] cursor-pointer bg-transparent"
    >
      <span className="flex flex-col gap-0.5 text-left min-w-0">
        <span
          className="font-medium text-teal-200 group-hover:text-teal-100 uppercase tracking-wide"
          style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 11 }}
        >
          {label}
        </span>
        {description && (
          <span
            className="text-teal-500"
            style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 10 }}
          >
            {description}
          </span>
        )}
      </span>

      {/* Toggle pill — visual stays compact, hit area is the whole row */}
      <span
        aria-hidden="true"
        className={`relative w-10 h-6 rounded-full transition-colors duration-300 shrink-0 ${
          enabled ? 'bg-gold-600/40 border border-gold-600/50' : 'bg-ink-700 border border-white/5'
        }`}
      >
        <span
          className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full transition-all duration-300 ${
            enabled
              ? 'left-[20px] bg-gold-400 shadow-[0_0_6px_rgba(212,160,23,0.6)]'
              : 'left-1 bg-silver-600'
          }`}
        />
      </span>
    </button>
  )
}
