/**
 * iOS WebKit can leave the native text caret drawn outside a focused search
 * field that sits inside an accelerated overflow scroller / sticky dock once
 * the soft keyboard opens (the caret floats above the field until the next
 * keystroke). Nudging the scroller by a pixel and back in the same task makes
 * WebKit recompute the caret rect without any visible movement. Re-run a few
 * times while the keyboard finishes animating.
 */
const CARET_RESYNC_DELAYS_MS = [0, 120, 350, 600, 900] as const

function findScrollParent(input: HTMLElement): HTMLElement | null {
  let node = input.parentElement
  while (node) {
    const overflowY = window.getComputedStyle(node).overflowY
    const scrollable =
      (overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight
    if (scrollable) return node
    node = node.parentElement
  }
  return null
}

/** Re-syncs the caret layer with the focused input's scroll container. */
export function resyncSearchCaret(input: HTMLInputElement): void {
  if (typeof window === 'undefined' || document.activeElement !== input) return
  const scroller = findScrollParent(input)
  if (!scroller) return
  const top = scroller.scrollTop
  scroller.scrollTop = top + 1
  scroller.scrollTop = top
}

/** Schedules caret re-syncs across the keyboard opening animation. */
export function scheduleSearchCaretResync(input: HTMLInputElement): void {
  if (typeof window === 'undefined') return
  for (const delay of CARET_RESYNC_DELAYS_MS) {
    window.setTimeout(() => resyncSearchCaret(input), delay)
  }
}
