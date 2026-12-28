'use client'
import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import type { AuthResult } from '@/hooks/useFirebase'

interface Props {
  onGuest: () => void
  onLogin: (id: string, password: string) => Promise<AuthResult>
  onRegister: (id: string, password: string) => Promise<AuthResult>
  /** True when a guest profile is waiting to be merged into the next account. */
  pendingGuestData?: boolean
}

type Mode = 'welcome' | 'login' | 'register'

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

/** Mirrors the server-side rule in useFirebase so users get instant feedback. */
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,29}$/

function validateId(id: string): string | null {
  if (!id) return 'Enter a Perry Hub ID'
  if (id.length < 3) return 'ID must be at least 3 characters'
  if (id.length > 30) return 'ID must be 30 characters or fewer'
  if (!ID_PATTERN.test(id) || id.includes('..') || id.endsWith('.')) {
    return 'Use 3–30 letters, numbers, dots, underscores or hyphens — no spaces or @'
  }
  return null
}

function EyeIcon({ off = false }: { off?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.6" />
      {off ? <path d="M3 3l18 18" /> : null}
    </svg>
  )
}

export default function AuthScreen({ onGuest, onLogin, onRegister, pendingGuestData = false }: Props) {
  const [mode, setMode] = useState<Mode>('welcome')
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const idRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const switchMode = (next: Mode) => {
    setMode(next)
    setError('')
    if (next === 'login' || next === 'register') {
      setPassword('')
      setShowPassword(false)
    }
  }

  const handleBack = () => {
    setMode('welcome')
    setError('')
    setId('')
    setPassword('')
    setShowPassword(false)
  }

  const handleSubmit = async () => {
    if (loading) return
    const trimmedId = id.trim()
    if (!trimmedId) {
      setError('Enter a Perry Hub ID')
      idRef.current?.focus()
      return
    }
    if (!password) {
      setError('Enter your password')
      passwordRef.current?.focus()
      return
    }
    if (mode === 'register') {
      const idProblem = validateId(trimmedId)
      if (idProblem) {
        setError(idProblem)
        idRef.current?.focus()
        return
      }
      // New accounts need 6+ characters (Firebase Auth minimum); legacy
      // passwords of any length still migrate on login.
      if (password.length < 6) {
        setError('Password must be at least 6 characters')
        passwordRef.current?.focus()
        return
      }
    }

    setLoading(true)
    setError('')

    try {
      const result = mode === 'login'
        ? await onLogin(trimmedId, password)
        : await onRegister(trimmedId, password)
      if (!result.ok) {
        setError(result.error)
      }
    } catch {
      setError('Something went wrong — try again')
    } finally {
      setLoading(false)
    }
  }

  const errorSuggestsLogin = mode === 'register' && /already taken/i.test(error)

  const fieldClass =
    'w-full rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 text-[16px] text-white/95 outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 focus:bg-white/[0.06]'

  return (
    <div
      className="app-shell fixed inset-0 z-[300] flex overflow-y-auto overscroll-contain"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {/* Ambient accent glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-32 left-1/2 h-80 w-[28rem] -translate-x-1/2 rounded-full blur-[110px]"
          style={{ background: 'rgb(var(--accent-rgb) / 0.20)' }}
        />
        <div className="absolute -bottom-32 right-[-20%] h-72 w-72 rounded-full bg-[#ff8c42]/[0.08] blur-[100px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="relative m-auto w-full max-w-[400px]"
      >
        <div className="card rounded-[28px] px-5 py-7 sm:px-7 sm:py-8">
          {/* Brand */}
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-[16px] border border-accent/35 bg-accent/15">
              <span className="text-[26px] leading-none text-accent" style={{ fontFamily: display }}>
                P
              </span>
            </div>
            <h1
              className="text-[30px] leading-none tracking-[0.16em] text-white"
              style={{ fontFamily: display }}
            >
              PERRY <span className="text-accent">HUB</span>
            </h1>
            <p
              className="mt-2.5 text-[10px] uppercase tracking-[0.2em] text-white/40"
              style={{ fontFamily: mono }}
            >
              {mode === 'welcome'
                ? 'Your shelf, synced across devices'
                : mode === 'login'
                  ? 'Welcome back'
                  : 'Create your Perry Hub ID'}
            </p>
          </div>

          {/* Guest data hand-off notice */}
          {pendingGuestData && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-accent/25 bg-accent/[0.08] px-3.5 py-3"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0 text-accent">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
              <p className="min-w-0 flex-1 text-[12px] leading-snug text-white/75">
                Your guest bookmarks, recents and settings are saved on this device — sign in or create an ID to carry them over.
              </p>
            </div>
          )}

          {/* Welcome mode */}
          {mode === 'welcome' && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="press flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-accent px-4 text-[14px] font-semibold text-accent-ink outline-offset-2"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="press flex min-h-[52px] w-full items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.04] px-4 text-[14px] font-semibold text-white/90 outline-offset-2 hover:bg-white/[0.07]"
              >
                Create ID
              </button>

              <div className="my-2 flex items-center gap-3">
                <span aria-hidden="true" className="h-px flex-1 bg-white/[0.07]" />
                <span className="text-[9.5px] uppercase tracking-[0.18em] text-white/30" style={{ fontFamily: mono }}>
                  or
                </span>
                <span aria-hidden="true" className="h-px flex-1 bg-white/[0.07]" />
              </div>

              <button
                type="button"
                onClick={onGuest}
                className="press-sm flex min-h-[48px] w-full items-center justify-center rounded-2xl px-4 text-[12.5px] font-medium text-white/65 outline-offset-2 hover:text-white"
              >
                Continue as guest
              </button>
              <p className="text-center text-[11px] leading-relaxed text-white/35">
                Guest progress stays on this device. Create an ID to keep bookmarks and
                settings in sync.
              </p>
            </div>
          )}

          {/* Login / Register mode */}
          {(mode === 'login' || mode === 'register') && (
            <form
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                handleSubmit()
              }}
            >
              <div>
                <label
                  htmlFor="auth-id"
                  className="mb-1.5 block px-1 text-[10px] uppercase tracking-[0.16em] text-white/45"
                  style={{ fontFamily: mono }}
                >
                  Perry Hub ID
                </label>
                <input
                  ref={idRef}
                  id="auth-id"
                  type="text"
                  value={id}
                  onChange={(e) => {
                    setId(e.target.value)
                    if (error) setError('')
                  }}
                  placeholder="your-id"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      passwordRef.current?.focus()
                    }
                  }}
                  aria-describedby={mode === 'register' ? 'auth-id-hint' : undefined}
                  aria-invalid={!!error && error.toLowerCase().includes('id')}
                  className={`${fieldClass} min-h-[52px]`}
                />
                {mode === 'register' && (
                  <p id="auth-id-hint" className="mt-1.5 px-1 text-[11.5px] leading-snug text-white/40">
                    3–30 characters — letters, numbers, dots, underscores or hyphens. No spaces or @.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="mb-1.5 block px-1 text-[10px] uppercase tracking-[0.16em] text-white/45"
                  style={{ fontFamily: mono }}
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    ref={passwordRef}
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (error) setError('')
                    }}
                    placeholder={mode === 'register' ? 'At least 6 characters' : 'Your password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    enterKeyHint="done"
                    aria-describedby={mode === 'register' ? 'auth-password-hint' : undefined}
                    className={`${fieldClass} min-h-[52px] pr-14`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="press absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-white/45 hover:text-white"
                  >
                    <EyeIcon off={showPassword} />
                  </button>
                </div>
                {mode === 'register' && (
                  <p id="auth-password-hint" className="mt-1.5 px-1 text-[11.5px] leading-snug text-white/40">
                    At least 6 characters.
                  </p>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl border border-[#f87171]/25 bg-[#f87171]/10 px-3.5 py-3"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fca5a5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0">
                    <circle cx="12" cy="12" r="9.5" />
                    <path d="M12 7.5v5.5" />
                    <circle cx="12" cy="16.5" r="0.9" fill="#fca5a5" stroke="none" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium leading-snug text-[#fecaca]">{error}</p>
                    {errorSuggestsLogin && (
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="press-sm mt-2 inline-flex min-h-[36px] items-center rounded-lg text-[12px] font-semibold text-accent underline underline-offset-2"
                      >
                        Log in with this ID instead
                      </button>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`press mt-1 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-[14px] font-semibold outline-offset-2 ${
                  loading
                    ? 'cursor-not-allowed bg-accent/40 text-accent-ink/70'
                    : 'bg-accent text-accent-ink'
                }`}
              >
                {loading && (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                  />
                )}
                {loading
                  ? mode === 'login'
                    ? 'Signing in…'
                    : 'Creating ID…'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create ID'}
              </button>

              <div className="mt-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleBack}
                  className="press-sm flex min-h-[44px] items-center rounded-lg px-1 text-[12px] text-white/50 hover:text-white"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  className="press-sm flex min-h-[44px] items-center rounded-lg px-1 text-[12px] font-medium text-accent hover:opacity-80"
                >
                  {mode === 'login' ? 'New here? Create ID' : 'Already have an ID? Sign in'}
                </button>
              </div>
            </form>
          )}
        </div>

        {mode !== 'welcome' && (
          <button
            type="button"
            onClick={onGuest}
            className="press-sm mx-auto mt-4 flex min-h-[44px] items-center rounded-lg px-3 text-[12px] text-white/45 hover:text-white/80"
          >
            Continue as guest instead
          </button>
        )}
      </motion.div>
    </div>
  )
}
