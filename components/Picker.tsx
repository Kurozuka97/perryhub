'use client'
import { CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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

const mono = 'var(--font-mono), monospace'

/**
 * Touch-friendly replacement for native <select>. On iOS native selects
 * render as un-themeable light sheets, so this opens a spring bottom-sheet
 * list with 52px rows and safe-area padding. Uses the shared dialog stack
 * (Escape closes the topmost dialog). The sheet is portaled to <body> so it
 * sits above transformed/overflow-hidden parents such as the Settings panel.
 */
export default function Picker({ value, options, onChange, ariaLabel, style, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const selected = options.find((option) => option.value === value)

  useEffect(() => setMounted(true), [])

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
        className={`press-sm inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-left uppercase outline-offset-2 ${className}`}
        style={{
          background: 'var(--surface-2)',
          border: '1px solid var(--border)',
          fontFamily: mono,
          fontSize: 11,
          color: 'var(--accent)',
          letterSpacing: 0.8,
          ...style,
        }}
      >
        <span className="max-w-[150px] truncate">{selected?.label ?? value}</span>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-[260] flex items-end justify-center md:items-center md:p-6">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={close}
                  className="absolute inset-0 bg-black/65 backdrop-blur-sm"
                  aria-hidden="true"
                />
                <motion.div
                  ref={sheetRef}
                  role="listbox"
                  aria-label={ariaLabel}
                  tabIndex={-1}
                  initial={{ opacity: 0, y: 48, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 36, scale: 0.98 }}
                  transition={{ type: 'spring', damping: 32, stiffness: 380 }}
                  className="relative w-full max-h-[68dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-white/[0.09] bg-surface outline-none md:max-w-sm md:rounded-[28px] md:border"
                  style={{
                    boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
                    paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
                  }}
                >
                  <div aria-hidden="true" className="flex justify-center pt-2.5 pb-1 md:hidden">
                    <div className="h-1 w-10 rounded-full bg-white/20" />
                  </div>
                  <div
                    className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.06] px-5 pb-2 pt-2"
                    style={{ background: 'var(--surface)' }}
                  >
                    <span className="text-[10px] uppercase tracking-[0.18em] text-white/40" style={{ fontFamily: mono }}>
                      {ariaLabel}
                    </span>
                    <button
                      type="button"
                      onClick={close}
                      aria-label="Close picker"
                      className="press -mr-3 flex h-11 w-11 items-center justify-center rounded-full text-white/55 hover:text-white"
                    >
                      <svg width="12" height="12" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                  <div className="py-1.5">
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
                          className="press-sm flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 px-5 text-left uppercase"
                          style={{
                            fontFamily: mono,
                            fontSize: 12,
                            letterSpacing: 0.8,
                            color: isSelected ? 'var(--accent)' : 'rgba(238,247,247,0.72)',
                            background: isSelected ? 'rgb(var(--accent-rgb) / 0.1)' : 'transparent',
                          }}
                        >
                          <span className="truncate">{option.label}</span>
                          {isSelected && (
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/20">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  )
}
