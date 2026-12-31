import type { Channel } from './types.ts'

/**
 * Minimal M3U / M3U8 playlist parser.
 *
 * Handles CRLF line endings and directive lines (#EXTVLCOPT, #KODIPROP, …)
 * that some playlists place between `#EXTINF` and the stream URL. Only
 * http(s) stream URLs are kept — non-HTTP schemes (rtmp, udp, …) cannot be
 * played by browsers and `http://` streams are blocked as mixed content on
 * HTTPS pages like Perry Hub anyway.
 */
export function parseM3U(text: string, sourceLabel?: string): Channel[] {
  const lines = text.split(/\r?\n/)
  const channels: Channel[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line.startsWith('#EXTINF')) continue

    const name = line.match(/^(?:[^",]|"[^"]*")*,(.*)$/)?.[1]?.trim() || 'Unknown'
    const logo = line.match(/tvg-logo="([^"]+)"/)?.[1]
    const group = line.match(/group-title="([^"]+)"/)?.[1]
    const country = line.match(/tvg-country="([^"]+)"/)?.[1]
    const language = line.match(/tvg-language="([^"]+)"/)?.[1]

    let url = ''
    let j = i + 1
    while (j < lines.length) {
      const candidate = lines[j].trim()
      if (candidate.startsWith('#EXTINF')) break
      if (candidate && !candidate.startsWith('#')) {
        url = candidate
        break
      }
      j++
    }

    if (url && /^https?:\/\//i.test(url)) {
      const guideId = line.match(/(?:^|\s)tvg-id="([^"]+)"/)?.[1]?.trim()
      channels.push({ name, url, logo, group, country, language, source: sourceLabel, ...(guideId ? { guideId } : {}) })
    }
  }

  return channels
}
