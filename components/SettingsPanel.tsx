'use client'
import { useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { UserSettings, DNS_OPTIONS } from '@/lib/types'
import Toggle from './Toggle'
import Picker from './Picker'
import { useDialog } from '@/hooks/useDialog'

interface Props {
  open: boolean
  onClose: () => void
  settings: UserSettings
  onSave: (updates: Partial<UserSettings>) => void
  langs: string[]
  uid: string
  status: 'connecting' | 'online' | 'error'
  perryId: string | null
  authMode: 'loading' | 'auth' | 'guest' | 'user'
  onLogout: () => void
}

const mono = 'var(--font-mono), monospace'
const display = 'var(--font-display), sans-serif'

const rowStyle = {
  padding: '14px 20px',
  borderBottom: '1px solid rgba(255,255,255,0.04)',
} as const

export default function SettingsPanel({ open, onClose, settings, onSave, langs, uid, status, perryId, authMode, onLogout }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  useDialog(open, onClose, panelRef)

  const isUser = authMode === 'user' && !!perryId
  const statusColor = status === 'online' ? '#00c9c9' : status === 'error' ? '#ff4444' : '#7ecece'
  const statusLabel = status === 'online' ? 'Cloud Online' : status === 'error' ? 'Sync Error' : 'Connecting...'

  const langOptions = useMemo(
    () => [
      { value: 'all', label: 'Global' },
      ...langs.map((l) => ({ value: l, label: l.toUpperCase() })),
    ],
    [langs],
  )

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop — dims the page on mobile where the panel is a sheet */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[200] bg-black/60 md:bg-transparent"
            aria-hidden="true"
          />

          {/* Mobile: bottom sheet · Desktop: top-right dropdown */}
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            tabIndex={-1}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="fixed z-[201] flex flex-col overflow-y-auto overscroll-contain outline-none
              inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl
              md:inset-x-auto md:bottom-auto md:right-4 md:top-16 md:w-80 md:max-h-[calc(100dvh-5rem)] md:rounded-[10px]"
            style={{
              background: '#081414',
              border: '1px solid rgba(0,201,201,0.18)',
              boxShadow: '0 32px 64px rgba(0,0,0,0.7), 0 0 0 1px rgba(0,201,201,0.06)',
              paddingBottom: 'env(safe-area-inset-bottom)',
            }}
          >
            {/* Drag handle (mobile only) */}
            <div aria-hidden="true" className="md:hidden flex justify-center pt-2.5 pb-1">
              <div style={{ width: 36, height: 4, borderRadius: 99, background: 'rgba(0,201,201,0.25)' }} />
            </div>

            {/* ── HEADER ── */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(0,201,201,0.12) 0%, rgba(0,201,201,0.03) 100%)',
              borderBottom: '1px solid rgba(0,201,201,0.1)',
              padding: '16px 20px 16px',
            }}>
              <div className="flex items-center gap-4">
                {/* Avatar */}
                <div style={{
                  width: 52, height: 52, borderRadius: 12, flexShrink: 0,
                  background: isUser ? 'rgba(0,201,201,0.12)' : 'rgba(255,255,255,0.04)',
                  border: `1.5px solid ${isUser ? 'rgba(0,201,201,0.35)' : 'rgba(255,255,255,0.1)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {isUser ? (
                    <span style={{ fontFamily: display, fontSize: 26, color: '#00c9c9', lineHeight: 1 }}>
                      {perryId!.charAt(0).toUpperCase()}
                    </span>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7ecece" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="8" r="4"/>
                      <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                    </svg>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p style={{ fontFamily: mono, fontSize: 15, color: '#e8f5f5', letterSpacing: 2, lineHeight: 1, fontWeight: 600 }}>
                    {isUser ? perryId : 'Guest'}
                  </p>
                  <p style={{ fontFamily: mono, fontSize: 10, color: isUser ? '#00c9c9' : '#7ecece', textTransform: 'uppercase', letterSpacing: 2, marginTop: 5 }}>
                    {isUser ? 'Perry Hub ID' : 'Guest Session'}
                  </p>

                  {/* Sync badge */}
                  <div className="flex items-center gap-1.5 mt-2">
                    <span aria-hidden="true" style={{
                      width: 6, height: 6, borderRadius: '50%',
                      background: isUser ? '#00c9c9' : '#444',
                      boxShadow: isUser ? '0 0 6px #00c9c9' : 'none',
                    }} />
                    <span style={{ fontFamily: mono, fontSize: 10, color: isUser ? '#00c9c9' : '#6ababa', textTransform: 'uppercase', letterSpacing: 1.5 }}>
                      {isUser ? 'Synced' : 'Not Synced'}
                    </span>
                  </div>
                </div>

                {/* Close (mobile) — 44px target */}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close settings"
                  className="md:hidden flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-transparent border-0 cursor-pointer text-[#7ecece] hover:text-[#e8f5f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                >
                  <svg width="12" height="12" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                </button>
              </div>

              {/* Vault pill */}
              <div className="flex items-center gap-2 mt-4 px-3 py-2 rounded-md" style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.07)' }}>
                <span aria-hidden="true" style={{
                  width: 6, height: 6, borderRadius: '50%',
                  background: statusColor,
                  boxShadow: status === 'online' ? `0 0 6px ${statusColor}` : 'none',
                  flexShrink: 0,
                }} />
                <span style={{ fontFamily: mono, fontSize: 10, color: statusColor, textTransform: 'uppercase', letterSpacing: 1.5 }}>
                  {statusLabel}
                </span>
                {uid && (
                  <span style={{ fontFamily: mono, fontSize: 10, color: 'rgba(232,245,245,0.3)', letterSpacing: 1, marginLeft: 'auto' }}>
                    {uid.substring(0, 10)}…
                  </span>
                )}
              </div>
            </div>

            {/* ── SETTINGS ── */}
            <div style={{ borderBottom: '1px solid rgba(0,201,201,0.08)' }}>

              {/* NSFW */}
              <div style={{ padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                <Toggle
                  enabled={settings.showNSFW}
                  onToggle={() => onSave({ showNSFW: !settings.showNSFW })}
                  label="NSFW Overlay"
                  description="Show 18+ sources"
                />
              </div>

              {/* Language */}
              <div className="flex items-center justify-between gap-3" style={rowStyle}>
                <div className="min-w-0">
                  <p style={{ fontFamily: mono, fontSize: 11, color: '#c8e8e8', textTransform: 'uppercase', letterSpacing: 1, fontWeight: 500 }}>Language</p>
                  <p style={{ fontFamily: mono, fontSize: 10, color: '#5aacac', textTransform: 'uppercase', letterSpacing: 1, marginTop: 3 }}>Source filter</p>
                </div>
                <Picker
                  value={settings.prefLang}
                  options={langOptions}
                  onChange={(value) => onSave({ prefLang: value })}
                  ariaLabel="Preferred source language"
                  className="shrink-0"
                  style={{ background: 'rgba(0,201,201,0.08)', border: '1px solid rgba(0,201,201,0.2)', padding: '8px 12px', color: '#00c9c9', minWidth: 100 }}
                />
              </div>

              {/* DNS */}
              <div className="flex items-center justify-between gap-3" style={rowStyle}>
                <div className="min-w-0">
                  <p style={{ fontFamily: mono, fontSize: 11, color: '#c8e8e8', textTransform: 'uppercase', letterSpacing: 1, fontWeight: 500 }}>DNS</p>
                  <p style={{ fontFamily: mono, fontSize: 10, color: '#5aacac', textTransform: 'uppercase', letterSpacing: 1, marginTop: 3 }}>Network provider</p>
                </div>
                <Picker
                  value={settings.dnsProvider}
                  options={DNS_OPTIONS}
                  onChange={(value) => onSave({ dnsProvider: value })}
                  ariaLabel="DNS provider"
                  className="shrink-0"
                  style={{ background: 'rgba(0,201,201,0.08)', border: '1px solid rgba(0,201,201,0.2)', padding: '8px 12px', color: '#00c9c9', minWidth: 100 }}
                />
              </div>
            </div>

            {/* ── FOOTER ── */}
            <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {authMode === 'user' && (
                <button
                  type="button"
                  onClick={() => { onLogout(); onClose() }}
                  className="w-full min-h-[44px] rounded-md transition-colors cursor-pointer bg-[rgba(255,68,68,0.05)] border border-[rgba(255,68,68,0.25)] text-[#ff6060] hover:bg-[rgba(255,68,68,0.12)] hover:border-[rgba(255,68,68,0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                  style={{ padding: '10px 0', fontFamily: mono, fontSize: 10, letterSpacing: 2, textTransform: 'uppercase' }}
                >
                  Logout
                </button>
              )}
              {authMode === 'guest' && (
                <button
                  type="button"
                  onClick={() => { onLogout(); onClose() }}
                  className="w-full min-h-[44px] rounded-md transition-colors cursor-pointer bg-[rgba(0,201,201,0.06)] border border-[rgba(0,201,201,0.25)] text-[#00c9c9] hover:bg-[rgba(0,201,201,0.12)] hover:border-[rgba(0,201,201,0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                  style={{ padding: '10px 0', fontFamily: mono, fontSize: 10, letterSpacing: 2, textTransform: 'uppercase' }}
                >
                  Leave Guest
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="hidden md:block w-full min-h-[40px] rounded-md transition-colors cursor-pointer bg-transparent border border-[rgba(255,255,255,0.07)] text-[rgba(232,245,245,0.5)] hover:text-[#e8f5f5] hover:border-[rgba(255,255,255,0.15)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00c9c9]"
                style={{ padding: '8px 0', fontFamily: mono, fontSize: 10, letterSpacing: 2, textTransform: 'uppercase' }}
              >
                Close
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
