'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowUpRight, Film, Play, Search } from 'lucide-react'
import { isPublicHttpUrl } from '@/lib/net'
import Icon from './Icon'

const MoviePreview = dynamic(() => import('./MoviePreview'), {
  loading: () => <p id="movie-preview" role="status" className="mt-3 text-sm text-white/65">Opening preview…</p>,
})
const previewUrl = process.env.NEXT_PUBLIC_MOVIE_PREVIEW_URL || ''
const previewPath = previewUrl.startsWith('https://') && isPublicHttpUrl(previewUrl)
  ? new URL(previewUrl).pathname.toLowerCase()
  : ''
const previewFormat = previewPath.endsWith('.m3u8') ? 'hls' : previewPath.endsWith('.mp4') ? 'mp4' : null

const MOVIE_PROVIDERS = [
  { name: 'Plex', url: 'https://www.plex.tv/watch-free/', region: 'Multiple regions', offer: 'Free with ads', description: 'A rotating library of movies across genres.' },
  { name: 'Tubi', url: 'https://tubitv.com/movies', region: 'Selected markets', offer: 'Free with ads', description: 'Genre movies, indie films, and studio favourites.' },
  { name: 'ARTE Cinema', url: 'https://www.arte.tv/en/videos/cinema/', region: 'Europe · varies by title', offer: 'Free', description: 'European classics, contemporary films, and shorts.' },
  { name: 'TV5MONDE+', url: 'https://www.tv5mondeplus.com/', region: 'Selected markets', offer: 'Free', description: 'French-language cinema from around the world.' },
  { name: 'Korean Classic Film', url: 'https://www.youtube.com/@KoreanFilm', region: 'YouTube · varies by title', offer: 'Free', description: 'Classic films from the Korean Film Archive.' },
  { name: 'iQIYI', url: 'https://www.iq.com/', region: 'Selected markets', offer: 'Free and paid', description: 'Asian movies with multilingual subtitles on supported titles.' },
  { name: 'SBS On Demand', url: 'https://www.sbs.com.au/ondemand/', region: 'Australia', offer: 'Free account', description: 'International cinema curated by Australia’s public broadcaster.' },
  { name: 'Shahid', url: 'https://shahid.mbc.net/en/movies', region: 'Selected markets', offer: 'Free and paid', description: 'Arabic films, from Egyptian classics to recent releases.' },
  { name: 'MUBI', url: 'https://mubi.com/showing', region: 'Multiple regions', offer: 'Subscription', description: 'Curated independent and international cinema.' },
]

export default function MoviesSection() {
  const [showPreview, setShowPreview] = useState(false)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <section aria-label="Movie providers" className="dock-content mx-auto w-full max-w-6xl px-4 pt-3 md:px-8">
        {previewFormat && (
          <div className="glass-row mb-3 rounded-[22px] p-4">
            <h2 className="text-[15px] font-semibold text-white">Playback preview</h2>
            <button
              type="button"
              className="btn-glass press-sm mt-2 min-h-[44px] px-4 text-sm"
              aria-expanded={showPreview}
              aria-controls={showPreview ? 'movie-preview' : undefined}
              onClick={() => setShowPreview((open) => !open)}
            >
              <Icon icon={Play} size="sm" />
              {showPreview ? 'Close preview' : 'Watch preview'}
            </button>
            {showPreview && <MoviePreview url={previewUrl} format={previewFormat} />}
          </div>
        )}
        <a
          href="https://www.justwatch.com/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Find where to watch with JustWatch (opens in a new tab)"
          className="glass-row press-sm flex min-h-[78px] items-center gap-3 rounded-[22px] border border-accent/25 bg-accent/10 p-4"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-accent/20 text-accent">
            <Icon icon={Search} size="md" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-white">Find where to watch</span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-white/65">Search for a specific movie in your country with JustWatch.</span>
          </span>
          <Icon icon={ArrowUpRight} size="md" className="shrink-0 text-white/55" />
        </a>

        <h2 className="mt-6 text-[17px] font-semibold text-white">Browse providers</h2>
        <p className="mb-3 mt-1 text-[13px] text-white/60">Opens the provider in a new tab. Catalogues and availability vary by country.</p>

        <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {MOVIE_PROVIDERS.map(({ name, url, region, offer, description }) => (
            <li key={name}>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="glass-row press-sm flex h-full min-h-[100px] items-start gap-3 rounded-[20px] p-3.5"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-white/[0.07] text-accent">
                  <Icon icon={Film} size="md" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">{name}</span>
                  <span className="mt-0.5 block text-[11px] font-medium text-accent">{offer} · {region}</span>
                  <span className="mt-1 block text-[12px] leading-relaxed text-white/60">{description}</span>
                </span>
                <Icon icon={ArrowUpRight} size="sm" className="shrink-0 text-white/50" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
