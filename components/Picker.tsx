'use client'
import { CSSProperties, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useDialog } from '@/hooks/useDialog'

export interface PickerOption {
  value: string
  label: string
}

interface Props {
  value: string
  options: PickerOption[]
  onChange: (value: string) => void
  ariaLabel: string
  style?: CSSProperties
  className?: string
}

/**
 * Touch-friendly replacement for native <select>. On phones native selects
 * render as un-themeable light sheets on iOS and are easy to miss as small
 * controls; this opens a bottom-sheet list with 48px rows and safe-area
 * padding. Uses the same dialog stack as other modals (Escape closes topmost).
 */
export default function Picker({ value, options, onChange, ariaLabel, style, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const selected = options.find((option) => option.value === value)

  const close = () => setOpen(false)
  useDialog(open, close, sheetRef)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`inline-flex items-center justify-between gap-2 min-h-[40px] md:min-h-0 rounded cursor-pointer uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9] ${className}`}
        style={{
          background: 'transparent',
          border: '1px solid rgba(0,201,201,0.1)',
          padding: '5px 10px',
          fontFamily: 'var(--font-mono), monospace',
          fontSize: 11,
          color: '#7ecece',
          letterSpacing: 1,
          ...style,
        }}
      >
        <span className="truncate max-w-[140px]">{selected?.label ?? value}</span>
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[260] flex items-end md:items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={close}
              className="absolute inset-0"
              style={{ background: 'rgba(0,0,0,0.62)' }}
              aria-hidden="true"
            />
            <motion.div
              ref={sheetRef}
              role="listbox"
              aria-label={ariaLabel}
              tabIndex={-1}
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-full md:w-80 max-h-[70dvh] overflow-y-auto overscroll-contain outline-none rounded-t-2xl md:rounded-xl"
              style={{
                background: '#081414',
                border: '1px solid rgba(0,201,201,0.18)',
                boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
                paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
              }}
            >
              <div className="sticky top-0 flex items-center justify-between px-5 pt-3 pb-2" style={{ background: '#081414', borderBottom: '1px solid rgba(0,201,201,0.08)' }}>
                <span style={{ fontFamily: 'var(--font-mono), monospace', fontSize: 10, color: '#6ababa', textTransform: 'uppercase', letterSpacing: 2 }}>
                  {ariaLabel}
                </span>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close picker"
                  className="flex items-center justify-center min-w-[44px] min-h-[44px] -mr-3 rounded bg-transparent border-0 cursor-pointer text-[#6ababa] hover:text-[#e8f5f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                >
                  <svg width="12" height="12" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <div className="py-1">
                {options.map((option) => {
                  const isSelected = option.value === value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(option.value)
                        setOpen(false)
                      }}
                      className="w-full flex items-center justify-between gap-3 px-5 min-h-[48px] text-left uppercase transition-colors bg-transparent border-0 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                      style={{
                        fontFamily: 'var(--font-mono), monospace',
                        fontSize: 12,
                        letterSpacing: 1,
                        color: isSelected ? '#00c9c9' : 'rgba(232,245,245,0.72)',
                        background: isSelected ? 'rgba(0,201,201,0.08)' : 'transparent',
                      }}
                    >
                      <span className="truncate">{option.label}</span>
                      {isSelected && (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#00c9c9" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>
                  )
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
