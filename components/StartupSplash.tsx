'use client'

import { motion, useReducedMotion } from 'framer-motion'

export default function StartupSplash() {
  const reduceMotion = useReducedMotion()

  return (
    <motion.div
      role="status"
      data-startup-splash
      initial={false}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
      className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black"
    >
      <span className="sr-only">Opening Perry Hub</span>
      <div aria-hidden="true" className="flex flex-col items-center gap-4">
        <div className="relative grid h-24 w-24 place-items-center">
          <svg viewBox="0 0 96 96" className="absolute inset-0 -rotate-90 text-accent" fill="none">
            <circle cx="48" cy="48" r="44" stroke="currentColor" strokeWidth="2" opacity=".2" />
            <circle
              cx="48"
              cy="48"
              r="44"
              pathLength="100"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              className="startup-signal"
            />
          </svg>
          <span className="grid h-[70px] w-[70px] place-items-center rounded-full bg-accent text-[38px] font-extrabold leading-none text-[var(--accent-ink)]">
            P
          </span>
        </div>
        <span className="text-lg font-semibold tracking-tight text-white">Perry Hub</span>
      </div>
    </motion.div>
  )
}
