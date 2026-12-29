import assert from 'node:assert/strict'
import test from 'node:test'

import { parseRepoPayload } from '../lib/repo-parser.ts'
import { normalizeSources, sanitizeSource } from '../lib/source-utils.ts'

test('parseRepoPayload passes legacy array repos through', () => {
  const legacy = [
    { name: 'Tachiyomi: Kavita', lang: 'all', nsfw: 0, pkg: 'eu.kanade.tachiyomi.extension.all.kavita', baseUrl: 'https://kavita.example' },
  ]
  assert.deepEqual(parseRepoPayload(legacy), legacy)
  assert.deepEqual(parseRepoPayload([]), [])
})

test('parseRepoPayload flattens a Keiyoushi extension manifest', () => {
  const manifest = {
    extensionList: {
      extensions: [
        {
          name: 'MangaDex',
          packageName: 'eu.kanade.tachiyomi.extension.all.mangadex',
          versionName: '1.5.0',
          contentWarning: 'CONTENT_WARNING_MIXED',
          resources: { iconUrl: 'https://cdn.jsdelivr.net/gh/keiyoushi/extensions-source@main/src/all/mangadex/res/mipmap-xxxhdpi/ic_launcher.png' },
          sources: [
            { name: 'MangaDex', language: 'all', homeUrl: 'https://mangadex.org' },
            { name: 'MangaDex (2)', language: 'en', homeUrl: 'https://mangadex.org/' },
          ],
        },
        {
          name: 'Hidden NSFW',
          packageName: 'eu.kanade.tachiyomi.extension.en.hidden',
          versionName: '0.9',
          contentWarning: 'CONTENT_WARNING_NSFW',
          resources: { iconUrl: 'http://insecure.example/icon.png' },
          sources: [{ name: 'Hidden', language: 'en', homeUrl: 'https://hidden.example' }],
        },
        {
          name: 'No Sources',
          packageName: 'eu.kanade.tachiyomi.extension.en.empty',
          resources: {},
          sources: [],
        },
      ],
    },
  }

  const parsed = parseRepoPayload(manifest)
  assert.ok(parsed)
  assert.equal(parsed.length, 3)
  assert.deepEqual(parsed[0], {
    name: 'MangaDex',
    lang: 'all',
    nsfw: 0,
    baseUrl: 'https://mangadex.org',
    pkg: 'eu.kanade.tachiyomi.extension.all.mangadex',
    version: '1.5.0',
    iconUrl: 'https://cdn.jsdelivr.net/gh/keiyoushi/extensions-source@main/src/all/mangadex/res/mipmap-xxxhdpi/ic_launcher.png',
  })
  // Second source shares the extension's manifest icon URL check; third entry
  // maps its NSFW warning to nsfw=1 and drops the insecure http icon URL.
  assert.equal(parsed[1].name, 'MangaDex (2)')
  assert.equal(parsed[1].baseUrl, 'https://mangadex.org/')
  assert.equal(parsed[2].nsfw, 1)
  assert.equal('iconUrl' in parsed[2], false)
  assert.equal(parsed[2].name, 'Hidden')

  // normalizeSources dedupes the same URL (trailing slash) keeping the first.
  const deduped = normalizeSources(parsed)
  assert.equal(deduped.length, 2)
  assert.equal(deduped[0].name, 'MangaDex')
})

test('parseRepoPayload returns null for unrecognised shapes', () => {
  assert.equal(parseRepoPayload(null), null)
  assert.equal(parseRepoPayload('nope'), null)
  assert.equal(parseRepoPayload({ foo: 'bar' }), null)
  assert.equal(parseRepoPayload({ extensionList: { extensions: 'nope' } }), null)
})

test('sanitizeSource keeps only safe iconUrl and emoji fields', () => {
  const good = sanitizeSource({
    name: 'Ex',
    lang: 'en',
    nsfw: 0,
    baseUrl: 'https://example.com',
    iconUrl: 'https://cdn.example.com/i.png',
    emoji: ' 🔖 ',
  })
  assert.ok(good)
  assert.equal(good.iconUrl, 'https://cdn.example.com/i.png')
  assert.equal(good.emoji, '🔖')

  const bad = sanitizeSource({
    name: 'Ex',
    lang: 'en',
    nsfw: 0,
    baseUrl: 'https://example.com',
    iconUrl: 'http://cdn.example.com/i.png',
    emoji: 'too many chars',
  })
  assert.ok(bad)
  assert.equal('iconUrl' in bad, false)
  assert.equal('emoji' in bad, false)
})
