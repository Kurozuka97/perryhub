'use client'
import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Bookmark, CircleAlert, Eye, EyeOff } from 'lucide-react'
import type { AuthResult } from '@/hooks/useFirebase'
import Icon from './Icon'
import BrandMark from './BrandMark'

interface Props {
  onGuest: () => void
  onLogin: (id: string, password: string) => Promise<AuthResult>
  onRegister: (id: string, password: string) => Promise<AuthResult>
  /** True when a guest profile is waiting to be merged into the next account. */
  pendingGuestData?: boolean
}

type Mode = 'welcome' | 'login' | 'register'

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
    'w-full rounded-[16px] border border-white/[0.1] bg-white/[0.06] px-4 text-[16px] text-[#F5F5F7] outline-none placeholder:text-white/25 transition-colors focus:border-accent/60 focus:bg-white/[0.08]'

  const subtitle =
    mode === 'welcome'
      ? 'Your shelf, synced across devices'
      : mode === 'login'
        ? 'Welcome back'
        : 'Create your Perry Hub ID'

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
      {/* Slow aurora glow on the black cover */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="aurora-blob absolute -top-44 left-1/2 h-[30rem] w-[30rem] -translate-x-1/2 rounded-full blur-[120px]"
          style={{ background: 'radial-gradient(circle, rgb(var(--accent-rgb) / 0.42) 0%, transparent 66%)' }}
        />
        <div
          className="aurora-blob absolute -bottom-48 -left-24 h-[24rem] w-[24rem] rounded-full blur-[110px]"
          style={{ background: 'radial-gradient(circle, rgb(var(--accent-rgb) / 0.3) 0%, transparent 66%)', animationDelay: '-6s' }}
        />
        <div
          className="aurora-blob absolute -right-24 top-1/3 h-[22rem] w-[22rem] rounded-full blur-[110px]"
          style={{ background: 'radial-gradient(circle, rgb(var(--accent-rgb) / 0.18) 0%, transparent 66%)', animationDelay: '-11s' }}
        />
        <div
          className="absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at 50% 32%, transparent 0%, rgba(5,5,6,0.6) 72%)' }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="relative m-auto w-full max-w-[400px]"
      >
        {/* Brand bug */}
        <div className="flex flex-col items-center px-2 pb-7 pt-4 text-center">
          <BrandMark size={88} />
          <h1 className="mt-5 text-[34px] font-semibold leading-[1.2] tracking-[0.01em] text-[#F5F5F7] [word-spacing:0.08em]">
            Perry Hub
          </h1>
          <p className="mt-2.5 text-[14px] font-medium text-white/50">{subtitle}</p>
        </div>

        {/* Guest data hand-off notice */}
        {pendingGuestData && (
          <div
            role="status"
            className="glass-row mb-5 flex items-start gap-2.5 rounded-[18px] px-4 py-3"
          >
            <Icon icon={Bookmark} size="sm" className="mt-0.5 text-accent" />
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-white/70">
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
              className="btn-primary press w-full text-[15px] outline-offset-4"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="btn-glass press w-full text-[15px] outline-offset-4"
            >
              Create ID
            </button>

            <div className="my-2 flex items-center gap-3">
              <span aria-hidden="true" className="h-px flex-1 bg-white/[0.08]" />
              <span className="text-[12px] font-medium text-white/30">or</span>
              <span aria-hidden="true" className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <button
              type="button"
              onClick={onGuest}
              className="press-sm flex min-h-[48px] w-full items-center justify-center rounded-full px-4 text-[14px] font-medium text-white/65 outline-offset-2 hover:text-white"
            >
              Continue as guest
            </button>
            <p className="px-4 text-center text-[12px] leading-relaxed text-white/35">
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
                className="mb-1.5 block px-1 text-[12.5px] font-medium text-white/50"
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
                <p id="auth-id-hint" className="mt-1.5 px-1 text-[12px] leading-snug text-white/40">
                  3–30 characters — letters, numbers, dots, underscores or hyphens. No spaces or @.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block px-1 text-[12.5px] font-medium text-white/50"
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
                  className="press absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-white/45 hover:text-white"
                >
                  <Icon icon={showPassword ? EyeOff : Eye} size="md" />
                </button>
              </div>
              {mode === 'register' && (
                <p id="auth-password-hint" className="mt-1.5 px-1 text-[12px] leading-snug text-white/40">
                  At least 6 characters.
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[18px] border border-[#FF453A]/25 bg-[#FF453A]/10 px-4 py-3"
              >
                <Icon icon={CircleAlert} size="md" className="mt-0.5 text-[#FF8A80]" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium leading-snug text-[#FFB4AE]">{error}</p>
                  {errorSuggestsLogin && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="press-sm mt-2 inline-flex min-h-[36px] items-center rounded-lg text-[12.5px] font-semibold text-accent underline underline-offset-2"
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
              className="btn-primary press mt-1 w-full text-[15px] outline-offset-4"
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
                className="press-sm flex min-h-[44px] items-center rounded-full px-2 text-[13px] text-white/50 hover:text-white"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                className="press-sm flex min-h-[44px] items-center rounded-full px-2 text-[13px] font-medium text-accent hover:opacity-80"
              >
                {mode === 'login' ? 'New here? Create ID' : 'Already have an ID? Sign in'}
              </button>
            </div>
          </form>
        )}

        {mode !== 'welcome' && (
          <button
            type="button"
            onClick={onGuest}
            className="press-sm mx-auto mt-4 flex min-h-[44px] items-center rounded-full px-3 text-[13px] text-white/45 hover:text-white/80"
          >
            Continue as guest instead
          </button>
        )}
      </motion.div>
    </div>
  )
}
