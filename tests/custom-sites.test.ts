import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MAX_CUSTOM_SITES,
  buildCustomSite,
  customSiteToSource,
  findCustomSiteByUrl,
  normalizeCustomSiteUrl,
  sanitizeSiteEmoji,
  visibleCustomSites,
} from '../lib/custom-sites.ts'
import type { CustomSite } from '../lib/types.ts'

const NOW = '2026-01-02T03:04:05.000Z'

test('normalizeCustomSiteUrl adds https and rejects unsafe targets', () => {
  assert.equal(normalizeCustomSiteUrl('mangadex.org'), 'https://mangadex.org/')
  assert.equal(normalizeCustomSiteUrl('  https://mangadex.org/en  '), 'https://mangadex.org/en')
  assert.equal(normalizeCustomSiteUrl('http://example.com/a?b=1'), 'http://example.com/a?b=1')

  assert.equal(normalizeCustomSiteUrl('javascript:alert(1)'), null)
  assert.equal(normalizeCustomSiteUrl('ftp://example.com'), null)
  assert.equal(normalizeCustomSiteUrl('file:///etc/passwd'), null)
  assert.equal(normalizeCustomSiteUrl('http://localhost:3000'), null)
  assert.equal(normalizeCustomSiteUrl('192.168.1.10'), null)
  assert.equal(normalizeCustomSiteUrl('https://user:pass@example.com'), null)
  assert.equal(normalizeCustomSiteUrl(''), null)
  assert.equal(normalizeCustomSiteUrl('   '), null)
  assert.equal(normalizeCustomSiteUrl(123), null)
  assert.equal(normalizeCustomSiteUrl(`https://example.com/${'a'.repeat(2048)}`), null)
})

test('sanitizeSiteEmoji keeps short glyphs and drops whitespace/junk', () => {
  assert.equal(sanitizeSiteEmoji('🔖'), '🔖')
  assert.equal(sanitizeSiteEmoji(' 🔖 '), '🔖')
  assert.equal(sanitizeSiteEmoji('👨‍👩‍👧'), '👨‍👩‍👧')
  assert.equal(sanitizeSiteEmoji('two words'), undefined)
  assert.equal(sanitizeSiteEmoji(''), undefined)
  assert.equal(sanitizeSiteEmoji('abcdefghijkl'), undefined)
  assert.equal(sanitizeSiteEmoji(null), undefined)
})

test('buildCustomSite validates, normalizes and preserves ids when editing', () => {
  const first = buildCustomSite(
    { name: '  My   Reader ', url: 'reader.example', emoji: '📖', nsfw: true },
    [],
    null,
    NOW,
    () => 'site-fixed-1',
  )
  assert.equal(first.ok, true)
  if (!first.ok) return
  assert.deepEqual(first.site, {
    id: 'site-fixed-1',
    name: 'My Reader',
    url: 'https://reader.example/',
    addedAt: NOW,
    emoji: '📖',
    nsfw: true,
  })

  // Name falls back to the hostname when omitted.
  const nameless = buildCustomSite({ url: 'https://www.example.com/path' }, [], null, NOW, () => 'site-2')
  assert.equal(nameless.ok, true)
  if (nameless.ok) assert.equal(nameless.site.name, 'example.com')

  // Duplicate URLs are rejected (trailing slash is normalized away).
  const dup = buildCustomSite({ url: 'https://reader.example' }, [first.site], null, NOW, () => 'site-3')
  assert.equal(dup.ok, false)
  if (!dup.ok) assert.match(dup.error, /already/i)

  // Editing the same site is allowed and keeps id/addedAt.
  const edited = buildCustomSite(
    { name: 'Renamed', url: 'https://reader.example/', emoji: '' },
    [first.site],
    first.site,
    '2027-01-01T00:00:00.000Z',
    () => 'should-not-be-used',
  )
  assert.equal(edited.ok, true)
  if (edited.ok) {
    assert.equal(edited.site.id, 'site-fixed-1')
    assert.equal(edited.site.addedAt, NOW)
    assert.equal(edited.site.name, 'Renamed')
    assert.equal('emoji' in edited.site, false)
    assert.equal('nsfw' in edited.site, false)
  }

  // Invalid draft values produce friendly errors.
  const empty = buildCustomSite({ url: '   ' }, [], null)
  assert.equal(empty.ok, false)
  const invalid = buildCustomSite({ url: 'javascript:alert(1)' }, [], null)
  assert.equal(invalid.ok, false)
})

test('buildCustomSite enforces the My Sites limit for new sites only', () => {
  const existing: CustomSite[] = Array.from({ length: MAX_CUSTOM_SITES }, (_, i) => ({
    id: `s${i}`,
    name: `S${i}`,
    url: `https://example.com/${i}`,
    addedAt: NOW,
  }))
  const blocked = buildCustomSite({ url: 'https://overflow.example' }, existing, null, NOW, () => 'new')
  assert.equal(blocked.ok, false)
  if (!blocked.ok) assert.match(blocked.error, /full/i)

  const edit = buildCustomSite({ url: 'https://example.com/0', name: 'Zero' }, existing, existing[0], NOW, () => 'new')
  assert.equal(edit.ok, true)
})

test('customSiteToSource maps custom sites into sources', () => {
  const source = customSiteToSource({
    id: 's1',
    name: 'Reader',
    url: 'https://reader.example/',
    emoji: '📖',
    nsfw: true,
    addedAt: NOW,
  })
  assert.deepEqual(source, {
    name: 'Reader',
    lang: '',
    nsfw: 1,
    baseUrl: 'https://reader.example/',
    emoji: '📖',
  })
  const plain = customSiteToSource({ id: 's2', name: 'Plain', url: 'https://plain.example/', addedAt: NOW })
  assert.equal(plain.nsfw, 0)
  assert.equal('emoji' in plain, false)
})

test('visibleCustomSites hides 18+ sites until enabled and lookups work', () => {
  const sites: CustomSite[] = [
    { id: 'a', name: 'A', url: 'https://a.example/', addedAt: NOW },
    { id: 'b', name: 'B', url: 'https://b.example/', addedAt: NOW, nsfw: true },
  ]
  assert.deepEqual(visibleCustomSites(sites, false).map((s) => s.id), ['a'])
  assert.deepEqual(visibleCustomSites(sites, true).map((s) => s.id), ['a', 'b'])
  assert.deepEqual(visibleCustomSites(undefined, true), [])
  assert.equal(findCustomSiteByUrl(sites, 'https://b.example/')?.id, 'b')
  assert.equal(findCustomSiteByUrl(sites, 'https://missing.example/'), undefined)
  assert.equal(findCustomSiteByUrl(undefined, 'https://a.example/'), undefined)
})
