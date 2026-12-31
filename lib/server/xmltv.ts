import { SaxesParser } from 'saxes'
import type { ChannelGuide, Programme } from '../iptv-guide.ts'

const GUIDE_WINDOW_MS = 3 * 60 * 60 * 1000

function xmltvTime(value: string) {
  const parts = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s+([+-])(\d{2})(\d{2}))?$/.exec(value.trim())
  if (!parts) return NaN
  const [, year, month, day, hour, minute, second, sign, offsetHour, offsetMinute] = parts
  const utc = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`)
  const offset = (Number(offsetHour || 0) * 60 + Number(offsetMinute || 0)) * 60_000
  return utc + (sign === '-' ? offset : -offset)
}

export function parseXmlTv(xml: string, now: number): ChannelGuide {
  // Saxes handles XML entities and CDATA without fetching external DTDs.
  const parser = new SaxesParser()
  const guide: ChannelGuide = Object.create(null)
  let depth = 0
  let entry: (Programme & { channel: string }) | undefined
  let readingTitle = false

  parser.on('opentag', ({ name, attributes }) => {
    depth += 1
    if (depth === 2 && name === 'programme') {
      const channel = attributes.channel?.trim()
      const start = xmltvTime(attributes.start || '')
      const end = xmltvTime(attributes.stop || '')
      if (channel && channel.length <= 128 && end > start && end > now && start < now + GUIDE_WINDOW_MS) {
        entry = { channel, start, end, title: '' }
      }
    }
    if (depth === 3 && name === 'title' && entry && !entry.title) readingTitle = true
  })

  const appendTitle = (text: string) => {
    if (readingTitle && entry) entry.title = (entry.title + text).slice(0, 240)
  }
  parser.on('text', appendTitle)
  parser.on('cdata', appendTitle)
  parser.on('closetag', ({ name }) => {
    if (depth === 3 && name === 'title') readingTitle = false
    if (depth === 2 && name === 'programme' && entry) {
      const { channel, start, end, title } = entry
      const cleanTitle = title.replace(/\s+/g, ' ').trim()
      if (cleanTitle) (guide[channel] ??= []).push({ start, end, title: cleanTitle })
      entry = undefined
    }
    depth -= 1
  })

  parser.write(xml).close()
  for (const programmes of Object.values(guide)) programmes.sort((a, b) => a.start - b.start)
  return guide
}
