'use client'
import { useEffect, useState } from 'react'

/**
 * Registers the offline app-shell service worker in production and shows a
 * "New version ready" pill when a fresh deploy takes over an already-open
 * app (iOS Home Screen apps rarely reload on their own, so otherwise users
 * would keep running the previous bundle until they force-close the app).
 */
export default function ServiceWorkerRegister() {
  const [updateReady, setUpdateReady] = useState(false)

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

    let cancelled = false
    let registration: ServiceWorkerRegistration | null = null
    // A page that was already controlled before this effect is an update
    // taking over; an uncontrolled page being claimed is a first install.
    let hadController = !!navigator.serviceWorker.controller

    const onControllerChange = () => {
      if (!hadController) {
        hadController = true
        return
      }
      if (!cancelled) setUpdateReady(true)
    }
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    const trackWorker = (worker: ServiceWorker | null) => {
      if (!worker) return
      const onState = () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          worker.postMessage({ type: 'SKIP_WAITING' })
          if (!cancelled) setUpdateReady(true)
        }
      }
      worker.addEventListener('statechange', onState)
    }

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        if (cancelled) return
        registration = reg
        if (reg.waiting && navigator.serviceWorker.controller) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' })
          setUpdateReady(true)
        }
        if (reg.installing) trackWorker(reg.installing)
        reg.addEventListener('updatefound', () => {
          if (!cancelled) trackWorker(reg.installing)
        })
      } catch (error) {
        console.warn('[perryhub] service worker registration failed:', error)
      }
    }

    // Check for a new deploy whenever the app returns to the foreground or
    // regains connectivity — Home Screen apps resume rather than reload.
    const checkForUpdate = () => {
      if (document.visibilityState === 'visible') {
        registration?.update().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', checkForUpdate)
    window.addEventListener('online', checkForUpdate)

    if (document.readyState === 'complete') {
      void register()
    } else {
      window.addEventListener('load', register, { once: true })
    }

    return () => {
      cancelled = true
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      document.removeEventListener('visibilitychange', checkForUpdate)
      window.removeEventListener('online', checkForUpdate)
      window.removeEventListener('load', register)
    }
  }, [])

  if (!updateReady) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="sw-update-pill pointer-events-none fixed inset-x-0 z-[400] flex justify-center px-4"
    >
      <div className="glass-strong pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/[0.12] py-1.5 pl-4 pr-1.5 text-[13px] font-medium text-[#F5F5F7] shadow-tv">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" />
        <span>New version ready</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="press min-h-[38px] rounded-full bg-accent px-4 text-[12.5px] font-semibold text-accent-ink hover:brightness-105"
        >
          Reload
        </button>
      </div>
    </div>
  )
}
