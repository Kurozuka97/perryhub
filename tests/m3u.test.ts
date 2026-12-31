import test from 'node:test'
import assert from 'node:assert/strict'
import { parseM3U } from '../lib/m3u.ts'

test('parseM3U handles CRLF, directives between EXTINF and URL, and filters non-HTTP streams', () => {
  const playlist = [
    '#EXTM3U',
    '#EXTINF:-1 tvg-logo="http://logo/a.png" group-title="News" tvg-country="US",CNN',
    '#EXTVLCOPT:http-user-agent=Test',
    'http://example.com/a.m3u8',
    '#EXTINF:-1,RTMP only',
    'rtmp://example.com/live',
    '#EXTINF:-1,BBC',
    'https://example.com/b.m3u8',
  ].join('\r\n')

  const channels = parseM3U(playlist, 'Test Source')
  assert.equal(channels.length, 2)
  assert.deepEqual(channels[0], {
    name: 'CNN',
    url: 'http://example.com/a.m3u8',
    logo: 'http://logo/a.png',
    group: 'News',
    country: 'US',
    language: undefined,
    source: 'Test Source',
  })
  assert.equal(channels[1].name, 'BBC')
  assert.equal(channels[1].url, 'https://example.com/b.m3u8')
})

test('parseM3U does not pair an EXTINF line with a following EXTINF line', () => {
  const playlist = ['#EXTINF:-1,No URL', '#EXTINF:-1,Has URL', 'https://example.com/ok.m3u8'].join('\n')
  const channels = parseM3U(playlist)
  assert.equal(channels.length, 1)
  assert.equal(channels[0].name, 'Has URL')
})

test('parseM3U retains guide IDs and commas in quoted metadata and channel names', () => {
  const playlist = '#EXTINF:-1 tvg-id=" channel.1 " tvg-name="Channel, HD",Channel, Live\nhttps://example.com/live.m3u8'
  const [channel] = parseM3U(playlist)
  assert.equal(channel.guideId, 'channel.1')
  assert.equal(channel.name, 'Channel, Live')
})
