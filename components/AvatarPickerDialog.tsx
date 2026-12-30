'use client'
import { useCallback, useRef, useState, type ChangeEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ImagePlus, LoaderCircle, X } from 'lucide-react'
import {
  AVATAR_PRESETS,
  AVATAR_UPLOAD_DIMENSION,
  DEFAULT_AVATAR,
  sanitizeAvatar,
} from '@/lib/avatar'
import type { UserSettings } from '@/lib/types'
import { useDialog } from '@/hooks/useDialog'
import Icon from './Icon'
import UserAvatar from './UserAvatar'

interface Props {
  open: boolean
  avatar?: string
  isUser: boolean
  onClose: () => void
  /** Persists the new avatar value (synced with settings). */
  onSave: (updates: Partial<UserSettings>) => Promise<boolean>
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024

/** Centre-crops a photo to a square and encodes it as a tiny WebP/JPEG data URL. */
async function fileToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('Choose a photo file (PNG, JPG, WebP or GIF)')
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('That photo is too large — pick one under 12 MB')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Could not read that photo — try another one'))
      image.src = objectUrl
    })

    const width = image.naturalWidth
    const height = image.naturalHeight
    const side = Math.min(width, height)
    if (!side) throw new Error('Could not read that photo — try another one')

    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_UPLOAD_DIMENSION
    canvas.height = AVATAR_UPLOAD_DIMENSION
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare that photo on this device')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(
      image,
      Math.round((width - side) / 2),
      Math.round((height - side) / 2),
      side,
      side,
      0,
      0,
      AVATAR_UPLOAD_DIMENSION,
      AVATAR_UPLOAD_DIMENSION,
    )

    let dataUrl = canvas.toDataURL('image/webp', 0.85)
    if (!dataUrl.startsWith('data:image/webp')) {
      // Browsers without WebP encoding fall back to JPEG; flatten transparency first.
      context.globalCompositeOperation = 'destination-over'
      context.fillStyle = '#0b0b0f'
      context.fillRect(0, 0, AVATAR_UPLOAD_DIMENSION, AVATAR_UPLOAD_DIMENSION)
      dataUrl = canvas.toDataURL('image/jpeg', 0.85)
    }

    const clean = sanitizeAvatar(dataUrl)
    if (!clean) throw new Error('That photo could not be used — try another one')
    return clean
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Profile icon picker: built-in presets + photo upload. Bottom sheet on
 * phones, centered dialog on desktop. Sits above the Settings panel (z-220).
 */
export default function AvatarPickerDialog({ open, avatar, isUser, onClose, onSave }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useDialog(open, onClose, dialogRef)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const activeValue = sanitizeAvatar(avatar) ?? DEFAULT_AVATAR

  const applyAvatar = useCallback(
    async (value: string) => {
      const clean = sanitizeAvatar(value)
      if (!clean) return
      setError('')
      try {
        if (!(await onSave({ avatar: clean }))) setError('Could not save the icon — try again')
      } catch {
        setError('Could not save the icon — try again')
      }
    },
    [onSave],
  )

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      const dataUrl = await fileToAvatarDataUrl(file)
      void applyAvatar(dataUrl)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not read that photo — try another one')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="avatar-picker"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[220] flex items-end justify-center md:items-center md:p-6"
        >
          <div
            onClick={onClose}
            aria-hidden="true"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Profile icon"
            tabIndex={-1}
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.98 }}
            transition={{ type: 'spring', damping: 32, stiffness: 380 }}
            className="relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[32px] border-t border-white/[0.09] bg-[var(--surface-solid)] shadow-tv-lg outline-none md:max-w-md md:rounded-[32px] md:border"
            style={{ paddingBottom: 'max(0px, env(safe-area-inset-bottom))' }}
          >
            <div aria-hidden="true" className="flex shrink-0 justify-center pb-0.5 pt-2.5 md:hidden">
              <div className="h-1 w-10 rounded-full bg-white/25" />
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-2 md:pt-5">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-white/40">Your space</p>
                <h2 className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[#F5F5F7]">
                  Profile icon
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile icon picker"
                className="press glass flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.09] text-white/75 hover:text-white"
              >
                <Icon icon={X} size="md" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pb-6">
              <div className="flex items-center gap-4 rounded-[22px] border border-white/[0.07] bg-white/[0.04] p-4">
                <UserAvatar avatar={activeValue} isUser={isUser} size={72} shape="circle" />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold leading-snug text-[#F5F5F7]">
                    {isUser ? 'Your profile icon' : 'Guest profile icon'}
                  </p>
                  <p className="mt-1 text-[12.5px] leading-snug text-white/45">
                    Pick a preset or upload a photo. It syncs with your settings on every device.
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-2 px-1 text-[12.5px] font-medium text-white/50">Choose an icon</p>
                <div role="group" aria-label="Profile icon presets" className="grid grid-cols-4 gap-2">
                  {AVATAR_PRESETS.map((preset) => {
                    const value = `preset:${preset.id}`
                    const selected = activeValue === value
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={busy}
                        onClick={() => void applyAvatar(value)}
                        aria-label={preset.id === 'default' ? 'Use default profile icon' : `Use ${preset.label} profile icon`}
                        aria-pressed={selected}
                        className={`press-sm flex min-h-[86px] flex-col items-center justify-center gap-1.5 rounded-[18px] border px-1 py-2 transition-colors ${
                          selected
                            ? 'border-accent/60 bg-accent/15'
                            : 'border-white/[0.07] bg-white/[0.035] hover:bg-white/[0.07]'
                        }`}
                      >
                        <UserAvatar avatar={value} isUser={isUser} size={52} shape="circle" />
                        <span
                          className={`text-[11px] font-medium leading-none ${selected ? 'text-white' : 'text-white/55'}`}
                        >
                          {preset.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                  className="btn-glass press w-full gap-2 text-[14px] disabled:opacity-60"
                >
                  {busy ? (
                    <Icon icon={LoaderCircle} size="md" className="animate-spin-slow" />
                  ) : (
                    <Icon icon={ImagePlus} size="md" />
                  )}
                  {busy ? 'Preparing photo…' : 'Upload a photo'}
                </button>
                <input
                  id="avatar-upload"
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => void handleFile(event)}
                  disabled={busy}
                />
                <p className="mt-2 px-1 text-[12px] leading-snug text-white/40">
                  PNG, JPG, WebP or GIF. Cropped to a square and resized to {AVATAR_UPLOAD_DIMENSION}px on this
                  device before syncing.
                </p>
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-[14px] border border-[#FF453A]/25 bg-[#FF453A]/10 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-[#FFB4AE]"
                >
                  {error}
                </p>
              ) : null}

              <button
                type="button"
                onClick={onClose}
                className="btn-primary press w-full text-[14px]"
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
