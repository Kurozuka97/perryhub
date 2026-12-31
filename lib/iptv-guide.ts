export interface Programme {
  title: string
  start: number
  end: number
}

export type ChannelGuide = Record<string, Programme[]>

export const GUIDE_SOURCE = 'Pluto TV'

/** Programmes are sorted by start time; a gap is not a programme. */
export function nowAndNext(programmes: Programme[], now: number) {
  let current: Programme | undefined
  let next: Programme | undefined

  for (const programme of programmes) {
    if (programme.start > now) {
      if (!current || programme.start >= current.end) {
        next = programme
        break
      }
    } else if (programme.end > now) {
      current = programme
    }
  }
  return { current, next }
}
