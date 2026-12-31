'use client'

import { useRef } from 'react'
import { useHlsVideo } from '@/hooks/useHlsVideo'
import CaptionControl from './CaptionControl'

interface Props {
  url: string
  format: 'hls' | 'mp4'
}

export default function MoviePreview({ url, format }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const status = useHlsVideo(url, videoRef, format)

  return (
    <div id="movie-preview" className="mt-3 overflow-hidden rounded-[16px] border border-white/10 bg-black">
      <video
        ref={videoRef}
        className="aspect-video w-full"
        aria-label="Movie preview"
        controls
        playsInline
        hidden={status === 'error'}
      />
      {status === 'error' ? (
        <p role="alert" className="p-4 text-sm text-white/75">This preview could not play in your browser.</p>
      ) : (
        <div className="flex px-3 [&>label]:my-1">
          <CaptionControl videoRef={videoRef} />
        </div>
      )}
    </div>
  )
}
