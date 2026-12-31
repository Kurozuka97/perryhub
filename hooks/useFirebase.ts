'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import {
  signInAnonymously,
  onAuthStateChanged,
  User,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth'
import { doc, setDoc, onSnapshot, getDoc } from 'firebase/firestore'
import { auth, db, APP_ID } from '@/lib/firebase'
import { UserSettings, BookmarkedSource, RecentSource, Source } from '@/lib/types'
import { normalizeAccent } from '@/lib/accent'
import { getValidSourceUrl, cleanSourceName } from '@/lib/source-utils'
import { sanitizeAvatar } from '@/lib/avatar'
import { safeStorage } from '@/lib/storage'
import { normalizeEmbedExternalHosts } from '@/lib/embed-session'
import {
  hasMeaningfulGuestData,
  mergeGuestSettings,
  sanitizeSettingsPatch,
} from '@/lib/settings-io'

const DEFAULT_SETTINGS: UserSettings = {
  showNSFW: false,
  prefLang: 'all',
  bookmarks: [],
  recents: [],
  accent: 'blue',
  amoled: false,
  iptvFavorites: [],
  preferExternal: false,
  embedExternalHosts: [],
  customSites: [],
}

/** Keeps stored profiles on a valid accent and drops bad avatar values. */
function normalizeSettings(settings: UserSettings): UserSettings {
  const next: UserSettings = { ...settings, accent: normalizeAccent(settings.accent) }
  const avatar = sanitizeAvatar(next.avatar)
  if (avatar) next.avatar = avatar
  else delete next.avatar
  next.embedExternalHosts = normalizeEmbedExternalHosts(next.embedExternalHosts) || []
  return next
}

const MAX_RECENTS = 10
const MAX_RECENT_NOTE_CHARS = 60
const MODE_KEY = 'perry-hub-mode'
const SETTINGS_CACHE_PREFIX = 'perry-hub-settings-cache:'
/** Guest data kept on-device while the sign-in screen is shown, so it can be merged into the account. */
const GUEST_BACKUP_KEY = 'perry-hub-guest-backup'
const AUTH_EMAIL_DOMAIN = 'perryhub.app'
const BOOT_FALLBACK_MS = 5_000

function readGuestBackup(): unknown | null {
  const raw = safeStorage.getJSON<{ settings?: unknown }>(GUEST_BACKUP_KEY)
  if (!raw || typeof raw !== 'object') return null
  const patch = sanitizeSettingsPatch(raw.settings)
  return Object.keys(patch).length > 0 ? patch : null
}

function clearGuestBackup(): void {
  safeStorage.removeItem(GUEST_BACKUP_KEY)
}

function isWrongCredentialCode(code: string): boolean {
  return (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-login-credentials'
  )
}

export type AuthResult = { ok: true } | { ok: false; error: string }

// --- Account model ------------------------------------------------------
// Accounts are backed by Firebase Authentication (email/password provider)
// using an internal address derived from the Perry Hub ID:
//   <perryId>@perryhub.app
// No password verifiers or session tokens are ever stored in Firestore, so
// the account collection cannot be used to take over a session. Settings
// live under perryusers/{perryId} and Firestore rules bind that path to the
// matching authenticated email.
//
// Accounts created before this migration still exist in `perryaccounts/{id}`
// (read-only). On login they are verified locally against the stored
// verifier and transparently upgraded to a Firebase Auth account.

/** Perry Hub IDs are 3–30 chars: letters, numbers, dot, underscore, hyphen. */
export const PERRY_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,29}$/
export const PERRY_ID_HINT =
  'ID must be 3–30 characters: letters, numbers, dots, underscores or hyphens (no spaces or @).'

/**
 * Stricter than the raw pattern: Firebase Auth rejects e-mail addresses with
 * consecutive dots or a trailing dot, so those IDs would fail at sign-up with
 * a confusing auth/invalid-email error. Reject them up front instead.
 */
export function isValidPerryId(id: string): boolean {
  return PERRY_ID_PATTERN.test(id) && !id.includes('..') && !id.endsWith('.')
}

function toAuthEmail(id: string): string {
  return `${id.toLowerCase()}@${AUTH_EMAIL_DOMAIN}`
}

function perryIdFromUser(user: User): string | null {
  const email = (user.email || '').toLowerCase()
  const suffix = `@${AUTH_EMAIL_DOMAIN}`
  if (!email.endsWith(suffix)) return null
  return email.slice(0, -suffix.length)
}

function legacyAuthPassword(password: string): string {
  // Always >= 6 chars so migrated legacy accounts satisfy Firebase's minimum
  // password policy even if the original password was short.
  return `perry-legacy-v1:${password}`
}

// --- Legacy verifier helpers (migration only) ---------------------------

function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

async function hashPassword(
  password: string,
  saltHex: string,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations, hash: 'SHA-256' },
    key,
    256,
  )
  return bytesToHex(new Uint8Array(bits))
}

async function legacyHash(password: string): Promise<string> {
  const data = new TextEncoder().encode(password + 'perryhub-salt')
  const digest = await crypto.subtle.digest('SHA-256', data)
  return bytesToHex(new Uint8Array(digest))
}

/** Constant-time string comparison. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// --- Login attempt throttling (client-side UX guard) ---------------------

const MAX_ATTEMPTS = 5
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000
const MAX_TRACKED_IDS = 1000
const attemptLog = new Map<string, { count: number; windowStart: number }>()

function isLockedOut(id: string): boolean {
  const entry = attemptLog.get(id)
  if (!entry) return false
  if (Date.now() - entry.windowStart > ATTEMPT_WINDOW_MS) {
    attemptLog.delete(id)
    return false
  }
  return entry.count >= MAX_ATTEMPTS
}

function recordFailure(id: string): void {
  const now = Date.now()
  const entry = attemptLog.get(id)
  if (!entry || now - entry.windowStart > ATTEMPT_WINDOW_MS) {
    if (attemptLog.size >= MAX_TRACKED_IDS) {
      const oldest = attemptLog.keys().next().value
      if (oldest !== undefined) attemptLog.delete(oldest)
    }
    attemptLog.set(id, { count: 1, windowStart: now })
  } else {
    entry.count += 1
  }
}

function clearFailures(id: string): void {
  attemptLog.delete(id)
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : ''
}

function authErrorMessage(code: string): string {
  switch (code) {
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'Sign-in is not configured on this project yet'
    case 'auth/network-request-failed':
      return 'Network error — check your connection'
    case 'auth/too-many-requests':
      return 'Too many attempts — try again later'
    case 'auth/weak-password':
      return 'Password must be at least 6 characters'
    case 'auth/invalid-email':
      return PERRY_ID_HINT
    case 'auth/missing-password':
      return 'Enter your password'
    case 'auth/user-disabled':
      return 'This account has been disabled'
    case 'auth/unauthorized-domain':
      return 'Sign-in is not allowed from this address yet'
    default:
      return 'Something went wrong — try again'
  }
}

interface LegacyAccountDoc {
  passwordHash?: string
  salt?: string
  algorithm?: string
  iterations?: number
}

async function readLegacyAccount(id: string): Promise<LegacyAccountDoc | null> {
  try {
    // Legacy docs are only readable by signed-in users; anonymous sign-in is
    // enough and gets replaced by the real account on migration.
    if (!auth.currentUser) await signInAnonymously(auth)
    const snap = await getDoc(doc(db, `artifacts/${APP_ID}/perryaccounts/${id}`))
    return snap.exists() ? (snap.data() as LegacyAccountDoc) : null
  } catch {
    return null
  }
}

async function verifyLegacyPassword(account: LegacyAccountDoc, password: string): Promise<boolean> {
  if (account.algorithm === 'PBKDF2-SHA256' && account.salt) {
    const hashed = await hashPassword(password, account.salt, account.iterations || 150_000)
    return !!account.passwordHash && safeEqual(hashed, account.passwordHash)
  }
  if (account.passwordHash) {
    return safeEqual(await legacyHash(password), account.passwordHash)
  }
  return false
}

export type AuthMode = 'loading' | 'auth' | 'guest' | 'user'

function settingsDocPath(mode: AuthMode, uid: string, perryId: string | null): string | null {
  if (mode === 'user' && perryId) return `artifacts/${APP_ID}/perryusers/${perryId}/settings/profile`
  if (mode === 'guest' && uid) return `artifacts/${APP_ID}/users/${uid}/settings/profile`
  return null
}

export function useFirebase() {
  const [user, setUser] = useState<User | null>(null)
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS)
  const [status, setStatus] = useState<'connecting' | 'online' | 'error'>('connecting')
  const [authMode, setAuthMode] = useState<AuthMode>('loading')
  const [perryId, setPerryId] = useState<string | null>(null)
  const [guestDataPending, setGuestDataPending] = useState(false)

  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  // Let the sign-in screen mention that guest data will be carried over.
  useEffect(() => {
    setGuestDataPending(readGuestBackup() !== null)
  }, [])

  // True while an account deletion is in flight: stops the live settings
  // listener from recreating the freshly deleted cloud doc with defaults.
  const deletingAccountRef = useRef(false)

  const identityRef = useRef<{ mode: AuthMode; uid: string; perryId: string | null }>({
    mode: 'loading',
    uid: '',
    perryId: null,
  })
  useEffect(() => {
    identityRef.current = { mode: authMode, uid: user?.uid || '', perryId }
  }, [authMode, user, perryId])

  // Boot: Firebase Auth restores persisted sessions itself (IndexedDB backed).
  useEffect(() => {
    let cancelled = false
    let booted = false

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      if (cancelled) return
      booted = true

      if (u) {
        setUser(u)
        setStatus('online')
        const id = perryIdFromUser(u)
        if (id) {
          setPerryId(id)
          setAuthMode('user')
          safeStorage.setItem(MODE_KEY, 'user')
        } else if (u.isAnonymous) {
          setPerryId(null)
          setAuthMode('guest')
          safeStorage.setItem(MODE_KEY, 'guest')
        } else {
          setPerryId(null)
          setAuthMode('auth')
        }
        return
      }

      setUser(null)
      setPerryId(null)

      // Signed out explicitly, or a guest session whose anonymous user was
      // lost (e.g. Safari evicted storage) — try to re-establish guest mode.
      if (safeStorage.getItem(MODE_KEY) === 'guest') {
        signInAnonymously(auth).catch(() => {
          if (cancelled) return
          safeStorage.removeItem(MODE_KEY)
          setAuthMode('auth')
        })
        return
      }

      setAuthMode('auth')
    })

    // Never leave the user stuck on the splash if Firebase auth init stalls.
    const fallbackTimer = window.setTimeout(() => {
      if (cancelled || booted) return
      setAuthMode(safeStorage.getItem(MODE_KEY) === 'guest' ? 'guest' : 'auth')
    }, BOOT_FALLBACK_MS)

    return () => {
      cancelled = true
      window.clearTimeout(fallbackTimer)
      unsubscribe()
    }
  }, [])

  // Load settings for the active identity, with an instant local cache read
  // so offline / flaky networks never flash an empty library.
  useEffect(() => {
    const path = settingsDocPath(authMode, user?.uid || '', perryId)
    if (!path) return
    deletingAccountRef.current = false

    const cacheKey = SETTINGS_CACHE_PREFIX + (perryId || user!.uid)
    const cached = safeStorage.getJSON<Partial<UserSettings>>(cacheKey)
    if (cached) {
      setSettings(normalizeSettings({ ...DEFAULT_SETTINGS, ...cached }))
    }

    const ref = doc(db, path)
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (deletingAccountRef.current) return
        if (snap.exists()) {
          const merged = normalizeSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<UserSettings>) })
          setSettings(merged)
          safeStorage.setJSON(cacheKey, merged)
        } else {
          // Create the profile doc without writing any arrays/prefs, so a
          // concurrent guest→account merge can never be clobbered by defaults.
          setDoc(ref, { updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {})
        }
      },
      () => {
        if (!deletingAccountRef.current) setStatus('error')
      },
    )

    return () => unsubscribe()
  }, [user, authMode, perryId])

  const getSettingsRef = useCallback(() => {
    const path = settingsDocPath(
      identityRef.current.mode,
      identityRef.current.uid,
      identityRef.current.perryId,
    )
    return path ? doc(db, path) : null
  }, [])

  const persistSettingsCache = useCallback((next: UserSettings) => {
    const { perryId: currentId, uid } = identityRef.current
    const key = currentId || uid
    if (key) safeStorage.setJSON(SETTINGS_CACHE_PREFIX + key, next)
  }, [])

  const saveSettings = useCallback(
    async (updates: Partial<UserSettings>) => {
      const previous = settingsRef.current
      const next = { ...previous, ...updates }
      const ref = getSettingsRef()
      settingsRef.current = next
      setSettings(next)
      persistSettingsCache(next)

      if (!ref) return true
      try {
        await setDoc(ref, { ...updates, updatedAt: new Date().toISOString() }, { merge: true })
        if (ref.path === getSettingsRef()?.path) setStatus('online')
        return true
      } catch (error) {
        // Offline writes stay pending; a rejected promise is a write failure.
        console.warn('[perryhub] settings write rejected:', errorCode(error))
        if (ref.path === getSettingsRef()?.path) {
          if (settingsRef.current === next) {
            settingsRef.current = previous
            setSettings(previous)
            persistSettingsCache(previous)
          }
          setStatus('error')
        }
        return false
      }
    },
    [getSettingsRef, persistSettingsCache],
  )

  // Merge any guest profile saved when leaving guest mode into the account.
  // The backup is cleared only after the merged doc is safely written, so a
  // failed attempt is retried on the next sign-in.
  const applyGuestBackup = useCallback(
    async (id: string, path: 'account' | 'guest', uid: string, preferGuestPrefs: boolean) => {
      const guest = readGuestBackup()
      if (!guest) return
      const docPath =
        path === 'account'
          ? `artifacts/${APP_ID}/perryusers/${id}/settings/profile`
          : `artifacts/${APP_ID}/users/${uid}/settings/profile`
      try {
        const ref = doc(db, docPath)
        const snap = await getDoc(ref)
        const existing: UserSettings = snap.exists()
          ? normalizeSettings({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<UserSettings>) })
          : DEFAULT_SETTINGS
        const merged = mergeGuestSettings(existing, guest as Partial<UserSettings>, { preferGuestPrefs })
        await setDoc(ref, { ...merged, updatedAt: new Date().toISOString() }, { merge: true })
        // Reflect the merged profile right away (the snapshot listener will
        // confirm it) and update the offline cache.
        const cacheKey = SETTINGS_CACHE_PREFIX + (path === 'account' ? id : uid)
        safeStorage.setJSON(cacheKey, merged)
        settingsRef.current = merged
        setSettings(merged)
        clearGuestBackup()
        setGuestDataPending(false)
      } catch (error) {
        console.warn('[perryhub] guest data merge failed — keeping backup for next sign-in:', error)
      }
    },
    [],
  )

  // Register — create a Firebase Auth account for the Perry Hub ID.
  const register = useCallback(async (rawId: string, password: string): Promise<AuthResult> => {
    // IDs are case-insensitive and always stored lowercase (the derived
    // Firebase Auth e-mail is lowercase, and the greeting reads it from there).
    const id = rawId.trim().toLowerCase()
    const key = id
    if (!isValidPerryId(id)) {
      return { ok: false, error: PERRY_ID_HINT }
    }
    if (password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters' }
    }
    if (isLockedOut(key)) return { ok: false, error: 'Too many attempts — try again later' }

    let createdUser: User | null = null
    try {
      const credential = await createUserWithEmailAndPassword(auth, toAuthEmail(id), password)
      createdUser = credential.user

      // An un-migrated legacy account with the same ID must not be shadowed
      // (its settings doc would otherwise be inherited by this new account).
      const legacy = await readLegacyAccount(id)
      if (legacy) {
        try {
          await deleteUser(createdUser)
        } catch {
          await signOut(auth).catch(() => {})
        }
        // "Already taken" is not a failed credential attempt — never count it
        // toward the login lockout, or trying to register an existing ID a
        // few times would also block signing in to it.
        return { ok: false, error: 'ID already taken' }
      }

      clearFailures(key)
      safeStorage.setItem(MODE_KEY, 'user')
      await applyGuestBackup(key, 'account', '', true)
      return { ok: true }
    } catch (error) {
      const code = errorCode(error)
      if (code === 'auth/email-already-in-use') {
        return { ok: false, error: 'ID already taken' }
      }
      console.error('Register error:', error)
      if (code === 'auth/weak-password') {
        return { ok: false, error: authErrorMessage(code) }
      }
      recordFailure(key)
      return { ok: false, error: authErrorMessage(code) }
    }
  }, [applyGuestBackup])

  // Login — Firebase Auth first, then one-time transparent migration for
  // accounts created before the Firebase Auth migration.
  const login = useCallback(async (rawId: string, password: string): Promise<AuthResult> => {
    const raw = rawId.trim()
    const id = raw.toLowerCase()
    const key = id
    if (!isValidPerryId(id)) {
      return { ok: false, error: 'Wrong ID or password' }
    }
    if (isLockedOut(key)) return { ok: false, error: 'Too many attempts — try again later' }

    const email = toAuthEmail(id)

    try {
      await signInWithEmailAndPassword(auth, email, password)
      clearFailures(key)
      safeStorage.setItem(MODE_KEY, 'user')
      await applyGuestBackup(key, 'account', '', false)
      return { ok: true }
    } catch (error) {
      const code = errorCode(error)
      const canTryLegacy = isWrongCredentialCode(code)

      if (!canTryLegacy) {
        // Network / throttling / config errors are not wrong credentials, so
        // they must not count toward the client-side lockout.
        console.error('[auth] login failed:', code)
        return { ok: false, error: authErrorMessage(code) }
      }

      // --- Legacy migration path ---
      const legacy = (await readLegacyAccount(raw)) || (raw !== id ? await readLegacyAccount(id) : null)
      const valid = legacy ? await verifyLegacyPassword(legacy, password) : false
      if (!legacy || !valid) {
        recordFailure(key)
        return { ok: false, error: 'Wrong ID or password' }
      }

      const migratedPassword = legacyAuthPassword(password)
      try {
        // Already migrated on another device / earlier session
        await signInWithEmailAndPassword(auth, email, migratedPassword)
      } catch (migrateError) {
        if (errorCode(migrateError) !== 'auth/invalid-credential' && errorCode(migrateError) !== 'auth/user-not-found') {
          recordFailure(key)
          return { ok: false, error: authErrorMessage(errorCode(migrateError)) }
        }
        try {
          await createUserWithEmailAndPassword(auth, email, migratedPassword)
        } catch (createError) {
          const createCode = errorCode(createError)
          if (createCode === 'auth/email-already-in-use') {
            // Freshly migrated account with a regular password exists — the
            // password simply did not match it.
            recordFailure(key)
            return { ok: false, error: 'Wrong ID or password' }
          }
          recordFailure(key)
          return { ok: false, error: authErrorMessage(createCode) }
        }

        // Move legacy settings to the canonical lowercase path when needed.
        if (id !== key) {
          try {
            const oldPath = `artifacts/${APP_ID}/perryusers/${id}/settings/profile`
            const newPath = `artifacts/${APP_ID}/perryusers/${key}/settings/profile`
            const oldSnap = await getDoc(doc(db, oldPath))
            if (oldSnap.exists()) {
              await setDoc(doc(db, newPath), oldSnap.data(), { merge: true })
            }
          } catch {
            // best-effort migration
          }
        }
      }

      clearFailures(key)
      safeStorage.setItem(MODE_KEY, 'user')
      await applyGuestBackup(key, 'account', '', false)
      return { ok: true }
    }
  }, [applyGuestBackup])

  // Guest
  const continueAsGuest = useCallback(async () => {
    try {
      const credential = await signInAnonymously(auth)
      safeStorage.setItem(MODE_KEY, 'guest')
      setAuthMode('guest')
      // Returning to guest mode: restore the data saved when they left it.
      if (credential.user?.uid) {
        await applyGuestBackup('', 'guest', credential.user.uid, true)
      }
    } catch (error) {
      console.error('Guest sign-in error:', error)
      setStatus('error')
    }
  }, [applyGuestBackup])

  // Logout
  const logout = useCallback(async () => {
    // Leaving guest mode for the sign-in screen: snapshot the guest profile
    // locally so the next login/registration can merge it into the account.
    if (identityRef.current.mode === 'guest' && hasMeaningfulGuestData(settingsRef.current)) {
      const patch = sanitizeSettingsPatch(settingsRef.current)
      if (Object.keys(patch).length > 0) {
        safeStorage.setJSON(GUEST_BACKUP_KEY, {
          savedAt: new Date().toISOString(),
          settings: patch,
        })
        setGuestDataPending(true)
      }
    }
    safeStorage.removeItem(MODE_KEY)
    setPerryId(null)
    setAuthMode('auth')
    setSettings(DEFAULT_SETTINGS)
    setStatus('connecting')
    try {
      await signOut(auth)
    } catch {
      // ignore
    }
  }, [])

  // Delete account — self-service removal of the signed-in Perry ID.
  // Requires the current password (Firebase treats deletion as sensitive),
  // removes the cloud settings doc first so nothing is orphaned, then
  // deletes the Firebase Auth user and clears local caches.
  const deleteAccount = useCallback(async (password: string): Promise<AuthResult> => {
    const current = auth.currentUser
    const { mode, perryId: id } = identityRef.current
    if (!current || mode !== 'user' || !id) {
      return { ok: false, error: 'Not signed in' }
    }
    if (!password) {
      return { ok: false, error: 'Enter your password to confirm' }
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, error: "You're offline — check your connection and try again" }
    }

    try {
      const credential = EmailAuthProvider.credential(current.email || toAuthEmail(id), password)
      await reauthenticateWithCredential(current, credential)
    } catch (error) {
      const code = errorCode(error)
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-login-credentials'
      ) {
        return { ok: false, error: 'Wrong password' }
      }
      console.error('[auth] delete re-auth failed:', code)
      return { ok: false, error: authErrorMessage(code) }
    }

    // Remove the cloud settings document while still authenticated, using the
    // Firestore REST API. The SDK's deleteDoc resolves as soon as the write
    // hits the local offline cache, so it can lose the race against
    // deleteUser below (the queued write is then rejected as unauthenticated
    // and the data is orphaned). A REST DELETE confirms the server committed
    // it before the auth account disappears. The deleting flag stops the live
    // onSnapshot listener from recreating the doc with defaults when it sees
    // the document vanish.
    deletingAccountRef.current = true
    try {
      const token = await current.getIdToken(true)
      const projectId = auth.app.options.projectId
      if (!projectId) throw new Error('Missing Firebase project id')
      const url =
        `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents` +
        `/artifacts/${APP_ID}/perryusers/${encodeURIComponent(id)}/settings/profile`
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      // 404 means the document was already gone — nothing left to remove.
      if (!res.ok && res.status !== 404) {
        deletingAccountRef.current = false
        console.error('[auth] settings delete failed:', res.status)
        return { ok: false, error: 'Could not delete your data — try logging out and back in' }
      }
    } catch {
      deletingAccountRef.current = false
      return { ok: false, error: 'Could not reach the cloud — check your connection and try again' }
    }

    try {
      await deleteUser(current)
    } catch (error) {
      deletingAccountRef.current = false
      const code = errorCode(error)
      if (code === 'auth/requires-recent-login') {
        return { ok: false, error: 'Please log in again, then delete your account' }
      }
      console.error('[auth] delete account failed:', code)
      return { ok: false, error: authErrorMessage(code) }
    }

    safeStorage.removeItem(MODE_KEY)
    safeStorage.removeItem(SETTINGS_CACHE_PREFIX + id)
    setPerryId(null)
    setSettings(DEFAULT_SETTINGS)
    setAuthMode('auth')
    setStatus('connecting')
    // deletingAccountRef stays true until the next identity loads, so a late
    // snapshot from the closing listener cannot recreate the deleted doc.
    return { ok: true }
  }, [])

  // Toggle bookmark
  const toggleBookmark = useCallback(
    async (source: Source) => {
      const url = getValidSourceUrl(source) || '#'
      const name = cleanSourceName(source.name)
      const existing = settingsRef.current.bookmarks || []
      const isBookmarked = existing.some((b) => b.url === url)

      let updated: BookmarkedSource[]
      if (isBookmarked) {
        updated = existing.filter((b) => b.url !== url)
      } else {
        // Only include optional fields when set — Firestore rejects `undefined`.
        const entry: BookmarkedSource = {
          url,
          name,
          lang: source.lang,
          nsfw: source.nsfw,
          addedAt: new Date().toISOString(),
        }
        if (source.pkg) entry.pkg = source.pkg
        if (source.iconUrl) entry.iconUrl = source.iconUrl
        if (source.emoji) entry.emoji = source.emoji
        updated = [...existing, entry]
      }

      await saveSettings({ bookmarks: updated })
    },
    [saveSettings],
  )

  const isBookmarked = useCallback(
    (url: string) => {
      return (settings.bookmarks || []).some((b) => b.url === url)
    },
    [settings.bookmarks],
  )

  // Add to recents — keeps a progress note and counts resumed visits.
  const addRecent = useCallback(
    async (source: {
      url: string
      name: string
      lang: string
      nsfw: number
      pkg?: string
      iconUrl?: string
      emoji?: string
    }) => {
      const existing = settingsRef.current.recents || []
      const previous = existing.find((r) => r.url === source.url)
      const filtered = existing.filter((r) => r.url !== source.url)
      // Only include optional fields when set — Firestore rejects `undefined`.
      const entry: RecentSource = {
        url: source.url,
        name: source.name,
        lang: source.lang,
        nsfw: source.nsfw,
        visitedAt: new Date().toISOString(),
        visits: (previous?.visits || 1) + 1,
      }
      if (source.pkg) entry.pkg = source.pkg
      if (source.iconUrl) entry.iconUrl = source.iconUrl
      if (source.emoji) entry.emoji = source.emoji
      if (previous?.note) entry.note = previous.note
      const updated: RecentSource[] = [entry, ...filtered].slice(0, MAX_RECENTS)

      await saveSettings({ recents: updated })
    },
    [saveSettings],
  )

  // Save (or clear) a short progress note such as "Ch. 42" on a recent entry.
  const updateRecentNote = useCallback(
    async (url: string, note: string) => {
      const trimmed = note.trim().replace(/\s+/g, ' ').slice(0, MAX_RECENT_NOTE_CHARS)
      const existing = settingsRef.current.recents || []
      let changed = false
      const updated = existing.map((entry) => {
        if (entry.url !== url) return entry
        changed = true
        if (!trimmed) {
          const rest = { ...entry }
          delete rest.note
          return rest
        }
        return { ...entry, note: trimmed }
      })
      if (changed) await saveSettings({ recents: updated })
    },
    [saveSettings],
  )

  // Change password — requires the current password (Firebase sensitive op).
  // Accounts migrated from the legacy store use a namespaced password, so the
  // fallback re-auth tries that variant before reporting a wrong password.
  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthResult> => {
      const current = auth.currentUser
      const { mode, perryId: id } = identityRef.current
      if (!current || mode !== 'user' || !id) {
        return { ok: false, error: 'Not signed in' }
      }
      if (!currentPassword) {
        return { ok: false, error: 'Enter your current password' }
      }
      if (newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters' }
      }
      if (newPassword === currentPassword) {
        return { ok: false, error: 'New password must be different from your current password' }
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { ok: false, error: "You're offline — check your connection and try again" }
      }

      const email = current.email || toAuthEmail(id)
      let reauthed = false
      try {
        await reauthenticateWithCredential(current, EmailAuthProvider.credential(email, currentPassword))
        reauthed = true
      } catch (error) {
        const code = errorCode(error)
        if (isWrongCredentialCode(code)) {
          try {
            await reauthenticateWithCredential(
              current,
              EmailAuthProvider.credential(email, legacyAuthPassword(currentPassword)),
            )
            reauthed = true
          } catch (legacyError) {
            const legacyCode = errorCode(legacyError)
            if (isWrongCredentialCode(legacyCode)) {
              return { ok: false, error: 'Current password is wrong' }
            }
            console.error('[auth] change-password re-auth failed:', legacyCode)
            return { ok: false, error: authErrorMessage(legacyCode) }
          }
        } else {
          console.error('[auth] change-password re-auth failed:', code)
          return { ok: false, error: authErrorMessage(code) }
        }
      }
      if (!reauthed) return { ok: false, error: 'Current password is wrong' }

      try {
        await updatePassword(current, newPassword)
        return { ok: true }
      } catch (error) {
        const code = errorCode(error)
        if (code === 'auth/weak-password') {
          return { ok: false, error: 'New password must be at least 6 characters' }
        }
        if (code === 'auth/requires-recent-login') {
          return { ok: false, error: 'Please log in again, then change your password' }
        }
        console.error('[auth] updatePassword failed:', code)
        return { ok: false, error: authErrorMessage(code) }
      }
    },
    [],
  )

  return {
    user,
    settings,
    saveSettings,
    status,
    authMode,
    perryId,
    guestDataPending,
    register,
    login,
    continueAsGuest,
    logout,
    deleteAccount,
    changePassword,
    toggleBookmark,
    isBookmarked,
    addRecent,
    updateRecentNote,
  }
}
