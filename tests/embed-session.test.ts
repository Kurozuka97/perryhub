import assert from 'node:assert/strict'
import test from 'node:test'

import {
  EMBED_DECISION_TTL_MS,
  EMBED_FAILURE_TTL_MS,
  buildEmbedDeepLink,
  buildProxyFrameUrl,
  clearLastEmbedUrls,
  createEmbedMemory,
  forgetLastEmbedUrl,
  getLastEmbedUrl,
  hostOfUrl,
  isHostMarkedExternal,
  normalizeEmbedExternalHosts,
  normalizeHost,
  parseEmbedDeepLink,
  rememberEmbedUrl,
  removeEmbedParamsFromHref,
  sanitizeEmbedName,
} from '../lib/embed-session.ts'
import { mergeGuestSettings, sanitizeSettingsPatch } from '../lib/settings-io.ts'

test('normalizeHost and hostOfUrl handle URLs, bare hosts and junk', () => {
  assert.equal(normalizeHost('Reader.Example.COM'), 'reader.example.com')
  assert.equal(normalizeHost('https://Reader.Example.com/path'), 'reader.example.com')
  assert.equal(normalizeHost('https://reader.example.com./x'), 'reader.example.com')
  assert.equal(normalizeHost('not a host'), '')
  assert.equal(normalizeHost(''), '')
  assert.equal(hostOfUrl('https://manga.example.org/ch/1'), 'manga.example.org')
  assert.equal(hostOfUrl('ftp://manga.example.org/ch/1'), '')
  assert.equal(hostOfUrl('nonsense'), '')
})

test('external host preferences normalize, dedupe and match hosts', () => {
  const hosts = normalizeEmbedExternalHosts([
    'https://Reader.Example.com/a',
    'reader.example.com',
    'bad host',
    42,
    'manga.example.org',
  ])
  assert.deepEqual(hosts, ['reader.example.com', 'manga.example.org'])
  assert.equal(normalizeEmbedExternalHosts('nope'), undefined)
  assert.equal(isHostMarkedExternal(hosts, 'https://reader.example.com/ch/9'), true)
  assert.equal(isHostMarkedExternal(hosts, 'https://other.example.net/'), false)
  assert.equal(isHostMarkedExternal(undefined, 'reader.example.com'), false)
})

test('buildProxyFrameUrl encodes the target URL', () => {
  assert.equal(
    buildProxyFrameUrl('https://reader.example.com/ch/1?x=1&y=2'),
    '/api/proxy?url=https%3A%2F%2Freader.example.com%2Fch%2F1%3Fx%3D1%26y%3D2',
  )
})

test('embed memory caches decisions and failures with an expiry', () => {
  let clock = 1_000
  const memory = createEmbedMemory(() => clock)
  assert.equal(memory.getDecision('reader.example.com'), null)

  memory.setDecision('reader.example.com', true)
  assert.deepEqual(memory.getDecision('https://reader.example.com/x'), { direct: true, at: 1_000 })

  clock += EMBED_DECISION_TTL_MS
  assert.equal(memory.getDecision('reader.example.com'), null)

  memory.setFailure('manga.example.org', 'Blocked')
  assert.equal(memory.getFailure('manga.example.org'), 'Blocked')
  clock += EMBED_FAILURE_TTL_MS
  assert.equal(memory.getFailure('manga.example.org'), null)

  memory.setDecision('a.example.com', false)
  memory.setFailure('a.example.com', 'Nope')
  memory.clearHost('a.example.com')
  assert.equal(memory.getDecision('a.example.com'), null)
  assert.equal(memory.getFailure('a.example.com'), null)

  memory.setDecision('b.example.com', true)
  memory.clear()
  assert.equal(memory.getDecision('b.example.com'), null)
})

test('last visited proxy page is remembered per host and resumed same-origin only', () => {
  clearLastEmbedUrls()
  assert.equal(getLastEmbedUrl('https://reader.example.com/ch/1'), null)

  rememberEmbedUrl('https://reader.example.com/ch/42?page=3')
  // Same page returns null (nothing to resume).
  assert.equal(getLastEmbedUrl('https://reader.example.com/ch/42?page=3'), null)
  // Another page on the same host resumes the saved chapter.
  assert.equal(
    getLastEmbedUrl('https://reader.example.com/'),
    'https://reader.example.com/ch/42?page=3',
  )
  // Different ports/subdomains do not resume across origins.
  assert.equal(getLastEmbedUrl('https://www.reader.example.com/'), null)

  forgetLastEmbedUrl('reader.example.com')
  assert.equal(getLastEmbedUrl('https://reader.example.com/'), null)

  // Unsafe or non-http(s) URLs are ignored.
  rememberEmbedUrl('javascript:alert(1)')
  rememberEmbedUrl('not a url')
  assert.equal(getLastEmbedUrl('https://reader.example.com/'), null)
  clearLastEmbedUrls()
})

test('deep-link helpers build, parse and strip embed params', () => {
  const link = buildEmbedDeepLink(
    'https://perryhub.vercel.app/?foo=1#top',
    'https://reader.example.com/ch/1?x=1',
    '  My   Reader  ',
  )
  const url = new URL(link)
  assert.equal(url.searchParams.get('foo'), '1')
  assert.equal(url.searchParams.get('embed'), 'https://reader.example.com/ch/1?x=1')
  assert.equal(url.searchParams.get('name'), 'My Reader')
  assert.equal(url.hash, '')

  const parsed = parseEmbedDeepLink(url.search)
  assert.deepEqual(parsed, {
    url: 'https://reader.example.com/ch/1?x=1',
    name: 'My Reader',
  })
  assert.equal(parseEmbedDeepLink('?embed=javascript%3Aalert(1)'), null)
  assert.equal(parseEmbedDeepLink('?embed=not-a-url'), null)
  assert.equal(parseEmbedDeepLink('?name=NoUrl'), null)

  assert.equal(
    removeEmbedParamsFromHref('https://perryhub.vercel.app/?foo=1&embed=x&name=y#h'),
    '/?foo=1#h',
  )
  assert.equal(sanitizeEmbedName('  a\n\tb  '), 'a b')
  assert.equal(sanitizeEmbedName(undefined), '')
})

test('settings sanitize and merge the per-site external host list', () => {
  const patch = sanitizeSettingsPatch({
    embedExternalHosts: ['https://Reader.Example.com/x', 'reader.example.com', 'bad host'],
  })
  assert.deepEqual(patch.embedExternalHosts, ['reader.example.com'])

  const merged = mergeGuestSettings(
    {
      showNSFW: false,
      prefLang: 'all',
      bookmarks: [],
      recents: [],
      accent: 'blue',
      amoled: false,
      iptvFavorites: [],
      preferExternal: false,
      customSites: [],
      embedExternalHosts: ['reader.example.com'],
    },
    { embedExternalHosts: ['https://manga.example.org/a', 'READER.example.com'] },
  )
  assert.deepEqual(merged.embedExternalHosts, ['reader.example.com', 'manga.example.org'])
})
