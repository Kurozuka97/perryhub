'use client'
import { useEffect, useState, type RefObject } from 'react'

function captionTracks(video: HTMLVideoElement) {
  return Array.from(video.textTracks).filter((track) => track.kind === 'captions' || track.kind === 'subtitles')
}

export default function CaptionControl({ videoRef }: { videoRef: RefObject<HTMLVideoElement | null> }) {
  const [tracks, setTracks] = useState<TextTrack[]>([])
  const [selected, setSelected] = useState(-1)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const refresh = () => {
      const available = captionTracks(video)
      setTracks(available)
      setSelected(available.findIndex((track) => track.mode === 'showing'))
    }

    const list = video.textTracks
    list.addEventListener('addtrack', refresh)
    list.addEventListener('removetrack', refresh)
    list.addEventListener('change', refresh)
    video.addEventListener('loadedmetadata', refresh)
    refresh()
    return () => {
      list.removeEventListener('addtrack', refresh)
      list.removeEventListener('removetrack', refresh)
      list.removeEventListener('change', refresh)
      video.removeEventListener('loadedmetadata', refresh)
    }
  }, [videoRef])

  if (tracks.length === 0) return null

  return (
    <label
      className={`relative flex h-11 min-w-[44px] shrink-0 items-center justify-center rounded-full border text-[12px] font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-accent ${
        selected < 0 ? 'border-white/15 bg-white/5 text-white/80' : 'border-accent/45 bg-accent/15 text-accent'
      }`}
    >
      <span aria-hidden="true">CC</span>
      <select
        aria-label="Captions and subtitles"
        className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
        value={selected}
        onChange={(event) => {
          const index = Number(event.target.value)
          tracks.forEach((track, i) => { track.mode = i === index ? 'showing' : 'disabled' })
          setSelected(index)
        }}
      >
        <option value={-1}>Off</option>
        {tracks.map((track, index) => (
          <option key={index} value={index}>{track.label || track.language || `Track ${index + 1}`}</option>
        ))}
      </select>
    </label>
  )
}
