'use client'
import { useState } from 'react'
import { motion } from 'framer-motion'
import type { AuthResult } from '@/hooks/useFirebase'

interface Props {
  onGuest: () => void
  onLogin: (id: string, password: string) => Promise<AuthResult>
  onRegister: (id: string, password: string) => Promise<AuthResult>
}

type Mode = 'welcome' | 'login' | 'register'

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

export default function AuthScreen({ onGuest, onLogin, onRegister }: Props) {
  const [mode, setMode] = useState<Mode>('welcome')
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async () => {
    if (loading) return
    if (!id.trim() || !password.trim()) {
      setError('Fill in both fields')
      return
    }
    if (id.length < 3) {
      setError('ID must be at least 3 characters')
      return
    }
    // New accounts need 6+ characters (Firebase Auth minimum); legacy
    // passwords of any length still migrate on login.
    if (mode === 'register' && password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setLoading(true)
    setError('')

    try {
      const result = mode === 'login'
        ? await onLogin(id.trim(), password)
        : await onRegister(id.trim(), password)
      if (!result.ok) {
        setError(result.error)
      }
    } catch {
      setError('Something went wrong — try again')
    } finally {
      setLoading(false)
    }
  }

  const handleBack = () => {
    setMode('welcome')
    setError('')
    setId('')
    setPassword('')
  }

  const inputStyle = {
    fontFamily: mono,
    fontSize: 16,
    color: '#e8f5f5',
    paddingBottom: 8,
    minHeight: 44,
  }

  return (
    <div
      className="h-dvh fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto"
      style={{
        background: '#060d0e',
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      <div className="absolute inset-0 pointer-events-none" style={{
        background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(0,180,180,0.08) 0%, transparent 70%)'
      }} />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-sm my-auto"
        style={{
          background: '#0a1a1b',
          border: '1px solid rgba(0,201,201,0.12)',
          borderRadius: 8,
          padding: 'clamp(20px, 6vw, 32px)',
        }}
      >
        {/* Logo */}
        <div className="mb-8 text-center">
          <h1 style={{ fontFamily: display, fontSize: 36, letterSpacing: 4, color: '#00c9c9' }}>
            PERRY HUB
          </h1>
          <p style={{ fontFamily: mono, fontSize: 10, color: '#6ababa', textTransform: 'uppercase', letterSpacing: 3, marginTop: 4 }}>
            {mode === 'welcome' ? 'Official Portal of Truck-Kun Survivors' : mode === 'login' ? 'Welcome back' : 'Create account'}
          </p>
        </div>

        {/* Welcome mode */}
        {mode === 'welcome' && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full min-h-[48px] py-3 rounded transition-colors cursor-pointer bg-[rgba(0,201,201,0.1)] hover:bg-[rgba(0,201,201,0.18)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
              style={{
                border: '1px solid rgba(0,201,201,0.25)',
                color: '#00c9c9',
                fontFamily: mono,
                fontSize: 11,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className="w-full min-h-[48px] py-3 rounded transition-colors cursor-pointer bg-transparent text-[#7ecece] hover:text-[#00c9c9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
              style={{
                border: '1px solid rgba(0,201,201,0.12)',
                fontFamily: mono,
                fontSize: 11,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              Create ID
            </button>
            <div style={{ height: 1, background: 'rgba(0,201,201,0.06)', margin: '4px 0' }} />
            <button
              type="button"
              onClick={onGuest}
              className="w-full min-h-[48px] py-3 rounded transition-colors cursor-pointer bg-transparent text-[#b8e0e0] hover:text-[#e8f5f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
              style={{
                border: 'none',
                fontFamily: mono,
                fontSize: 10,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              Continue as Guest
            </button>
          </div>
        )}

        {/* Login / Register mode */}
        {(mode === 'login' || mode === 'register') && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => { e.preventDefault(); handleSubmit() }}
          >
            <div>
              <label htmlFor="auth-id" style={{ fontFamily: mono, fontSize: 10, color: '#7ecece', textTransform: 'uppercase', letterSpacing: 1, display: 'block', marginBottom: 8 }}>
                Perry Hub ID
              </label>
              <input
                id="auth-id"
                type="text"
                value={id}
                onChange={e => { setId(e.target.value); setError('') }}
                placeholder="your-id"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                className="w-full bg-transparent outline-none border-0 border-b border-[rgba(0,201,201,0.2)] focus:border-[#00c9c9]"
                style={inputStyle}
              />
            </div>

            <div>
              <label htmlFor="auth-password" style={{ fontFamily: mono, fontSize: 10, color: '#7ecece', textTransform: 'uppercase', letterSpacing: 1, display: 'block', marginBottom: 8 }}>
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={e => { setPassword(e.target.value); setError('') }}
                placeholder="••••••••"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                enterKeyHint="done"
                className="w-full bg-transparent outline-none border-0 border-b border-[rgba(0,201,201,0.2)] focus:border-[#00c9c9]"
                style={inputStyle}
              />
            </div>

            {error && (
              <p role="alert" style={{ fontFamily: mono, fontSize: 10, color: '#ff4444', textTransform: 'uppercase', letterSpacing: 1 }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`w-full min-h-[48px] py-3 rounded transition-colors mt-2 border border-[rgba(0,201,201,0.25)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9] ${loading ? 'cursor-not-allowed bg-[rgba(0,201,201,0.05)] text-[#4a9090]' : 'cursor-pointer bg-[rgba(0,201,201,0.1)] text-[#00c9c9] hover:bg-[rgba(0,201,201,0.18)]'}`}
              style={{
                fontFamily: mono,
                fontSize: 11,
                letterSpacing: 1,
                textTransform: 'uppercase',
              }}
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Login' : 'Create ID'}
            </button>

            <div className="flex items-center justify-between mt-1 gap-2">
              <button
                type="button"
                onClick={handleBack}
                className="min-h-[44px] px-1 bg-transparent border-0 cursor-pointer text-[#6ababa] hover:text-[#7ecece] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                style={{ fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}
                className="min-h-[44px] px-1 bg-transparent border-0 cursor-pointer text-[#6ababa] hover:text-[#7ecece] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                style={{ fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}
              >
                {mode === 'login' ? 'Create new ID' : 'Already have ID'}
              </button>
              <button
                type="button"
                onClick={onGuest}
                className="min-h-[44px] px-1 bg-transparent border-0 cursor-pointer text-[#b8e0e0] hover:text-[#e8f5f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                style={{ fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 }}
              >
                Guest
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  )
}
