'use client'
import { useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { House, Search } from 'lucide-react'
import { Destination } from '@/lib/types'
import Icon from './Icon'
import TabGlyph from './TabGlyph'

interface Props {
  activeKey: Destination
  onNavigate: (destination: Destination) => void
}

type DockItem = { key: Destination; label: string }

const DOCK_ITEMS: DockItem[] = [
  { key: 'home', label: 'Home' },
  { key: 'manga', label: 'Manga' },
  { key: 'anime', label: 'Anime' },
  { key: 'alternative', label: 'Alt' },
  { key: 'iptv', label: 'Live' },
  { key: 'mysites', label: 'My Sites' },
]

const DRAG_THRESHOLD_PX = 8

type DockGesture = {
  pointerId: number
  startX: number
  startY: number
  index: number
  moved: boolean
}

/**
 * Persistent floating phone dock. Every destination stays visible in one glass
 * capsule across Home and the library sections. In portrait, the capsule dips
 * around a raised Search button in the middle (short landscape turns the same
 * row into the compact top dock). Press a tab and slide across the row — the
 * highlight travels with your finger and releasing switches the page to that
 * section. Hidden while a source is embedded.
 */
export default function MobileTabBar({ activeKey, onNavigate }: Props) {
  const reduceMotion = useReducedMotion()
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([])
  const gestureRef = useRef<DockGesture | null>(null)
  const suppressClickRef = useRef(false)

  const pillTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 30, stiffness: 420 }
  const tapTransition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, damping: 28, stiffness: 420 }

  const activeIndex = DOCK_ITEMS.findIndex((item) => item.key === activeKey)
  const highlightedIndex = previewIndex ?? activeIndex

  const openItem = (index: number) => {
    const item = DOCK_ITEMS[index]
    if (!item) return
    onNavigate(item.key)
  }

  const indexAtPoint = (clientX: number) => {
    let closest = 0
    let closestDistance = Number.POSITIVE_INFINITY
    buttonRefs.current.forEach((button, index) => {
      if (!button) return
      const rect = button.getBoundingClientRect()
      const distance = Math.abs(clientX - (rect.left + rect.width / 2))
      if (distance < closestDistance) {
        closest = index
        closestDistance = distance
      }
    })
    return closest
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (gestureRef.current) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const button = (event.target as Element | null)?.closest<HTMLElement>('[data-dock-index]')
    if (!button) return
    const index = Number(button.dataset.dockIndex)
    if (!Number.isInteger(index)) return
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      index,
      moved: false,
    }
    setPreviewIndex(index)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    const dx = event.clientX - gesture.startX
    const dy = event.clientY - gesture.startY
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      gesture.moved = true
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Pointer capture can fail if the gesture ended between events.
      }
    }
    const nextIndex = indexAtPoint(event.clientX)
    if (nextIndex !== gesture.index) {
      gesture.index = nextIndex
      setPreviewIndex(nextIndex)
    }
  }

  const finishPointer = (event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    gestureRef.current = null
    setPreviewIndex(null)
    if (cancelled || !gesture.moved) return
    suppressClickRef.current = true
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 0)
    openItem(gesture.index)
  }

  const handleItemClick = (index: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    openItem(index)
  }

  // The raised middle button is a shortcut to the search field on whichever
  // screen is open (Home, a library tab or Live TV).
  const focusSearch = () => {
    const input = document.querySelector<HTMLInputElement>(
      '#global-search, #library-search, #iptv-search',
    )
    if (input) {
      input.focus({ preventScroll: true })
      return
    }
    onNavigate('home')
  }

  const renderItem = (item: DockItem, index: number) => {
    const isHome = item.key === 'home'
    const active = activeKey === item.key
    const highlighted = highlightedIndex === index
    return (
      <motion.button
        key={item.key}
        ref={(node) => {
          buttonRefs.current[index] = node
        }}
        type="button"
        data-dock-index={index}
        onClick={() => handleItemClick(index)}
        aria-label={isHome ? undefined : `Open ${item.label}`}
        aria-current={active ? 'page' : undefined}
        whileTap={reduceMotion ? undefined : { scale: 0.94 }}
        transition={tapTransition}
        className={`touch-dock-item press relative flex min-h-[56px] min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 rounded-[18px] outline-offset-[-2px] transition-colors ${
          highlighted ? 'text-[#F5F5F7]' : 'text-white/55 hover:text-white/85'
        }`}
      >
        {highlighted && (
          <motion.span
            aria-hidden="true"
            layoutId="mobile-dock-active-pill"
            transition={pillTransition}
            className="absolute inset-0 rounded-[18px] border border-accent/35"
            style={{
              background: 'linear-gradient(180deg, rgb(var(--accent-rgb) / 0.24), rgb(var(--accent-rgb) / 0.10))',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 0 22px rgb(var(--accent-rgb) / 0.18)',
            }}
          />
        )}
        <span className={`relative transition-colors ${highlighted ? 'text-accent' : 'text-white/55'}`}>
          {item.key === 'home' ? (
            <Icon icon={House} size="lg" fill="currentColor" />
          ) : (
            <TabGlyph tab={item.key} size={22} filled={highlighted} />
          )}
        </span>
        <span
          className={`relative whitespace-nowrap text-[10px] leading-none tracking-[-0.01em] transition-colors ${
            highlighted ? 'font-semibold text-[#F5F5F7]' : 'font-medium text-white/45'
          }`}
        >
          {item.label}
        </span>
      </motion.button>
    )
  }

  return (
    <div
      className="touch-dock pointer-events-none absolute inset-x-0 bottom-0 z-40 md:hidden"
    >
      <nav aria-label="Primary" className="touch-dock-nav pointer-events-auto relative mx-auto max-w-[540px]">
        <div
          aria-hidden="true"
          className="absolute -inset-x-1 -top-2 bottom-1 -z-10 rounded-[32px] bg-black/55 blur-xl"
        />
        <div className="touch-dock-shell relative">
          <div aria-hidden="true" className="touch-dock-surface" />
          <div
            className="touch-dock-row relative flex touch-none select-none items-stretch px-0.5 py-1"
            style={{ touchAction: 'none', WebkitUserSelect: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => finishPointer(event, false)}
            onPointerCancel={(event) => finishPointer(event, true)}
            onContextMenu={(event) => event.preventDefault()}
          >
            {DOCK_ITEMS.slice(0, 3).map((item, index) => renderItem(item, index))}
            <span aria-hidden="true" className="touch-dock-gap shrink-0" />
            {DOCK_ITEMS.slice(3).map((item, index) => renderItem(item, index + 3))}
          </div>
          <motion.button
            type="button"
            onClick={focusSearch}
            aria-label="Search everything"
            whileTap={reduceMotion ? undefined : { scale: 0.93 }}
            transition={tapTransition}
            className="touch-dock-fab absolute top-0 z-10 flex items-center justify-center rounded-full"
            style={{
              color: 'var(--accent-ink)',
              background: 'linear-gradient(180deg, rgb(var(--accent-rgb) / 0.98), rgb(var(--accent-rgb) / 0.86))',
              boxShadow: '0 10px 24px rgb(var(--accent-rgb) / 0.38), inset 0 1px 0 rgba(255,255,255,0.34)',
            }}
          >
            <Icon icon={Search} size="lg" strokeWidth={2.3} />
          </motion.button>
        </div>
      </nav>
    </div>
  )
}
