import assert from 'node:assert/strict'
import test from 'node:test'

import {
  SETTINGS_EXPORT_APP,
  SETTINGS_EXPORT_VERSION,
  exportSettingsText,
  hasMeaningfulGuestData,
  mergeGuestSettings,
  parseSettingsFile,
  sanitizeSettingsPatch,
  type SettingsPatch,
} from '../lib/settings-io.ts'
import { MAX_CUSTOM_SITES } from '../lib/custom-sites.ts'
import type { CustomSite, RecentSource, UserSettings } from '../lib/types.ts'

const NOW = '2026-01-02T03:04:05.000Z'

function baseSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    showNSFW: false,
    prefLang: 'all',
    bookmarks: [],
    recents: [],
    accent: 'blue',
    amoled: false,
    iptvFavorites: [],
    preferExternal: false,
    ...overrides,
  }
}

test('sanitizeSettingsPatch keeps valid fields and drops unknown ones', () => {
  const patch = sanitizeSettingsPatch(
    {
      showNSFW: true,
      amoled: true,
      preferExternal: true,
      accent: 'lilac',
      prefLang: 'EN',
      avatar: 'preset:fox',
      updatedAt: '2000-01-01T00:00:00.000Z',
      hacker: 'nope',
    },
    NOW,
  )
  assert.deepEqual(patch, {
    showNSFW: true,
    amoled: true,
    preferExternal: true,
    accent: 'lilac',
    prefLang: 'EN',
    avatar: 'preset:fox',
  })
  assert.equal('updatedAt' in patch, false)
})

test('sanitizeSettingsPatch drops invalid avatar values', () => {
  assert.deepEqual(sanitizeSettingsPatch({ avatar: 'preset:missing' }, NOW), {})
  assert.deepEqual(sanitizeSettingsPatch({ avatar: 'javascript:alert(1)' }, NOW), {})
  assert.deepEqual(sanitizeSettingsPatch({ avatar: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }, NOW), {})
  assert.deepEqual(sanitizeSettingsPatch({ avatar: '' }, NOW), {})
  // A valid uploaded data URL survives a settings import.
  const dataUrl = 'data:image/webp;base64,aGVsbG8='
  assert.deepEqual(sanitizeSettingsPatch({ avatar: dataUrl }, NOW), { avatar: dataUrl })
})

test('drops legacy dnsProvider values from stored settings and backups', () => {
  const patch = sanitizeSettingsPatch(
    { accent: 'lilac', dnsProvider: 'https://dns.google/resolve', prefLang: 'EN' },
    NOW,
  )
  assert.deepEqual(patch, { accent: 'lilac', prefLang: 'EN' })

  const parsed = parseSettingsFile(
    JSON.stringify({
      app: SETTINGS_EXPORT_APP,
      version: SETTINGS_EXPORT_VERSION,
      settings: { accent: 'lilac', dnsProvider: 'https://dns.google/resolve' },
    }),
  )
  assert.equal(parsed.ok, true)
  if (parsed.ok) assert.equal('dnsProvider' in parsed.settings, false)
})

test('sanitizeSettingsPatch rejects invalid accent and language values', () => {
  const patch = sanitizeSettingsPatch(
    { accent: 'pink', prefLang: 'en us!' },
    NOW,
  )
  assert.deepEqual(patch, {})
  assert.deepEqual(sanitizeSettingsPatch(null), {})
  assert.deepEqual(sanitizeSettingsPatch([]), {})
})

test('sanitizeSettingsPatch migrates legacy accent ids to the Living Room palette', () => {
  assert.deepEqual(sanitizeSettingsPatch({ accent: 'teal' }), { accent: 'blue' })
  assert.deepEqual(sanitizeSettingsPatch({ accent: 'orange' }), { accent: 'tangerine' })
  assert.deepEqual(sanitizeSettingsPatch({ accent: 'violet' }), { accent: 'lilac' })
})

test('sanitizeSettingsPatch, backups and guest merges support custom accent colours', () => {
  assert.deepEqual(sanitizeSettingsPatch({ accent: 'mint' }), { accent: 'mint' })
  assert.deepEqual(sanitizeSettingsPatch({ accent: '#FF6B9D' }), { accent: '#ff6b9d' })
  assert.deepEqual(sanitizeSettingsPatch({ accent: '#abc' }), { accent: '#aabbcc' })
  // Unsafe or malformed accent values are still dropped.
  assert.deepEqual(sanitizeSettingsPatch({ accent: '#12' }), {})
  assert.deepEqual(sanitizeSettingsPatch({ accent: 'url(javascript:alert(1))' }), {})

  const custom = baseSettings({ accent: '#ff6b9d' })
  assert.equal(hasMeaningfulGuestData(custom), true)
  const exported = exportSettingsText(custom, new Date(NOW))
  const parsed = parseSettingsFile(exported)
  assert.equal(parsed.ok, true)
  if (parsed.ok) assert.equal(parsed.settings.accent, '#ff6b9d')

  const merged = mergeGuestSettings(baseSettings({ accent: 'blue' }), custom, { preferGuestPrefs: true })
  assert.equal(merged.accent, '#ff6b9d')
  // Invalid guest accents never overwrite the account preference.
  const kept = mergeGuestSettings(
    baseSettings({ accent: 'lilac' }),
    { accent: 'not-a-colour' as never },
    { preferGuestPrefs: true },
  )
  assert.equal(kept.accent, 'lilac')
})

test('sanitizeSettingsPatch normalizes bookmarks, recents and favorites', () => {
  const patch = sanitizeSettingsPatch(
    {
      bookmarks: [
        { url: 'https://example.com/a', name: '  A  ', lang: 'EN', nsfw: true, addedAt: 'bad-date' },
        { url: 'https://example.com/a', name: 'duplicate', lang: 'EN', nsfw: 0 },
        { url: 'javascript:alert(1)', name: 'bad' },
        { url: 'https://example.com/b', name: '', lang: 'JP', nsfw: 0, pkg: 'pkg.b', addedAt: '2025-05-05T00:00:00Z' },
      ],
      recents: [
        { url: 'https://example.com/a', name: 'A', lang: 'EN', nsfw: 0, visitedAt: NOW, visits: 99.9, note: '  Ch. 42  ' },
        { url: 'https://example.com/c', name: 'C', lang: 'EN', nsfw: 0, visitedAt: 'nope', visits: 0, note: '   ' },
        { url: 'ftp://example.com/x', name: 'ftp' },
      ],
      iptvFavorites: ['https://example.com/live.m3u8', 'https://example.com/live.m3u8', 'not a url'],
    },
    NOW,
  )
  assert.ok(patch.bookmarks)
  assert.equal(patch.bookmarks.length, 2)
  assert.equal(patch.bookmarks[0].name, 'A')
  assert.equal(patch.bookmarks[0].nsfw, 1)
  assert.equal(patch.bookmarks[0].addedAt, NOW)
  assert.equal(patch.bookmarks[1].pkg, 'pkg.b')
  assert.equal(patch.bookmarks[1].name, 'https://example.com/b')

  assert.ok(patch.recents)
  assert.equal(patch.recents.length, 2)
  assert.equal(patch.recents[0].visits, 99)
  assert.equal(patch.recents[0].note, 'Ch. 42')
  assert.equal(patch.recents[1].visitedAt, NOW)
  assert.equal(patch.recents[1].visits, 1) // clamped to at least one visit
  assert.equal('note' in patch.recents[1], false)

  assert.deepEqual(patch.iptvFavorites, ['https://example.com/live.m3u8'])
})

test('exportSettingsText produces a versioned envelope that round-trips', () => {
  const settings = baseSettings({
    showNSFW: true,
    accent: 'tangerine',
    bookmarks: [{ url: 'https://example.com/a', name: 'A', lang: 'EN', nsfw: 0, addedAt: NOW }],
    recents: [{ url: 'https://example.com/b', name: 'B', lang: 'JP', nsfw: 1, visitedAt: NOW, visits: 3, note: 'S2 E5' }],
    iptvFavorites: ['https://example.com/stream.m3u8'],
  })
  const text = exportSettingsText(settings, new Date(NOW))
  const raw = JSON.parse(text)
  assert.equal(raw.app, SETTINGS_EXPORT_APP)
  assert.equal(raw.version, SETTINGS_EXPORT_VERSION)
  assert.equal(raw.exportedAt, NOW)

  const parsed = parseSettingsFile(text)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.exportedAt, NOW)
  assert.deepEqual(parsed.settings, sanitizeSettingsPatch(settings, NOW))
  assert.equal(parsed.settings.recents?.[0].note, 'S2 E5')
  assert.equal(parsed.settings.recents?.[0].visits, 3)
})

test('parseSettingsFile accepts a bare settings object', () => {
  const result = parseSettingsFile(JSON.stringify({ accent: 'lilac', bookmarks: [] }))
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.settings, { accent: 'lilac', bookmarks: [] })
})

test('parseSettingsFile rejects bad input with helpful errors', () => {
  const cases: Array<[string, RegExp]> = [
    ['', /empty/i],
    ['{not json', /valid JSON/i],
    ['[]', /No Perry Hub settings/i],
    ['{"app":"other-app","settings":{}}', /not a Perry Hub settings file/i],
    ['{"app":"perry-hub-settings","version":99,"settings":{"accent":"violet"}}', /newer version/i],
    ['{"app":"perry-hub-settings","settings":{}}', /No Perry Hub settings/i],
    ['{"app":"perry-hub-settings","version":1,"settings":{"unknown":true}}', /No Perry Hub settings/i],
    ['x'.repeat(512 * 1024 + 1), /too large/i],
  ]
  for (const [input, pattern] of cases) {
    const result = parseSettingsFile(input)
    assert.equal(result.ok, false, `expected failure for ${input.slice(0, 40)}`)
    if (result.ok) continue
    assert.match(result.error, pattern)
  }
})

test('hasMeaningfulGuestData ignores untouched defaults', () => {
  assert.equal(hasMeaningfulGuestData(baseSettings()), false)
  assert.equal(hasMeaningfulGuestData(baseSettings({ accent: 'blue', prefLang: 'all' })), false)
  // The default avatar is not meaningful guest data; a chosen one is.
  assert.equal(hasMeaningfulGuestData(baseSettings({ avatar: 'preset:default' })), false)
  assert.equal(hasMeaningfulGuestData(baseSettings({ avatar: 'preset:fox' })), true)
  assert.equal(hasMeaningfulGuestData(baseSettings({ accent: 'tangerine' })), true)
  assert.equal(hasMeaningfulGuestData(baseSettings({ amoled: true })), true)
  assert.equal(
    hasMeaningfulGuestData(baseSettings({
      bookmarks: [{ url: 'https://example.com', name: 'x', lang: 'EN', nsfw: 0, addedAt: NOW }],
    })),
    true,
  )
  assert.equal(hasMeaningfulGuestData(baseSettings({ iptvFavorites: ['https://example.com/x.m3u8'] })), true)
})

test('mergeGuestSettings unions data without losing either side', () => {
  const existing = baseSettings({
    accent: 'lilac',
    amoled: true,
    prefLang: 'JP',
    bookmarks: [{ url: 'https://example.com/account', name: 'Account', lang: 'EN', nsfw: 0, addedAt: NOW }],
    recents: [{ url: 'https://example.com/shared', name: 'Shared', lang: 'EN', nsfw: 0, visitedAt: '2026-01-01T00:00:00Z', visits: 2, note: 'Ch. 10' }],
    iptvFavorites: ['https://example.com/account.m3u8'],
  })
  const guest: SettingsPatch = {
    accent: 'tangerine',
    amoled: false,
    showNSFW: true,
    bookmarks: [
      { url: 'https://example.com/account', name: 'Dup', lang: 'EN', nsfw: 0, addedAt: NOW },
      { url: 'https://example.com/guest', name: 'Guest', lang: 'EN', nsfw: 0, addedAt: NOW },
    ],
    recents: [
      { url: 'https://example.com/shared', name: 'Shared newer', lang: 'EN', nsfw: 0, visitedAt: '2026-01-02T00:00:00Z', visits: 3 },
      { url: 'https://example.com/guest', name: 'Guest', lang: 'EN', nsfw: 0, visitedAt: NOW, note: 'Ch. 3' },
    ],
    iptvFavorites: ['https://example.com/guest.m3u8', 'https://example.com/account.m3u8'],
  }

  // Logging into an existing account keeps the account's appearance prefs
  // (avatar included; a bare preset:default on the guest side is ignored).
  const keepAccount = mergeGuestSettings(existing, guest)
  assert.equal(keepAccount.accent, 'lilac')
  assert.equal(keepAccount.amoled, true)
  assert.equal(keepAccount.showNSFW, false)
  assert.equal(keepAccount.prefLang, 'JP')
  assert.deepEqual(keepAccount.bookmarks?.map((b) => b.url), [
    'https://example.com/account',
    'https://example.com/guest',
  ])
  assert.deepEqual(keepAccount.iptvFavorites, [
    'https://example.com/account.m3u8',
    'https://example.com/guest.m3u8',
  ])
  const shared = keepAccount.recents?.find((r) => r.url === 'https://example.com/shared') as RecentSource
  assert.equal(shared.name, 'Shared newer')
  assert.equal(shared.visitedAt, '2026-01-02T00:00:00Z')
  assert.equal(shared.visits, 4) // 2 + 3 - 1 overlap
  assert.equal(shared.note, 'Ch. 10') // older note is preserved
  assert.equal(keepAccount.recents?.[0].url, 'https://example.com/guest')

  // New account / returning guest: the guest's preferences win.
  const guestWins = mergeGuestSettings(existing, guest, { preferGuestPrefs: true })
  assert.equal(guestWins.accent, 'tangerine')
  assert.equal(guestWins.amoled, false)
  assert.equal(guestWins.showNSFW, true)
  assert.equal(guestWins.prefLang, 'JP')
})

test('mergeGuestSettings carries the guest avatar when preferences win', () => {
  const existing = baseSettings()
  const guest: SettingsPatch = { avatar: 'preset:fox' }
  // Without preferGuestPrefs the account's look (default) is kept.
  assert.equal(mergeGuestSettings(existing, guest).avatar, undefined)
  // With preferGuestPrefs the guest's chosen icon is applied.
  assert.equal(mergeGuestSettings(existing, guest, { preferGuestPrefs: true }).avatar, 'preset:fox')
  // Invalid guest avatar values never make it into the merged profile.
  assert.equal(
    mergeGuestSettings(existing, { avatar: 'javascript:alert(1)' }, { preferGuestPrefs: true }).avatar,
    undefined,
  )
})

test('sanitizeSettingsPatch normalizes customSites (url, dedupe, limit, emoji, id)', () => {
  const patch = sanitizeSettingsPatch(
    {
      customSites: [
        { id: 'site-ok_1', name: '  Reader  ', url: 'https://reader.example/', emoji: ' 📖 ', nsfw: true, addedAt: 'bad-date' },
        { id: 'site-dup', name: 'Duplicate', url: 'https://reader.example', addedAt: NOW },
        { id: 'bad id!', name: '', url: 'https://www.example.com/path', emoji: 'nope nope' },
        { id: 'x-1', name: 'Local', url: 'http://localhost:3000' },
        { id: 'x-2', name: 'Script', url: 'javascript:alert(1)' },
        'not an object',
        { id: 'x-3', name: 'Bare', url: 'mangadex.org' },
      ],
      bookmarks: [
        {
          url: 'https://example.com/a',
          name: 'A',
          lang: 'EN',
          nsfw: 0,
          addedAt: NOW,
          iconUrl: 'https://cdn.example.com/i.png',
          emoji: '🔖',
        },
        { url: 'https://example.com/b', name: 'B', lang: 'EN', nsfw: 0, iconUrl: 'http://bad.example/i.png', emoji: '' },
      ],
      recents: [
        {
          url: 'https://example.com/a',
          name: 'A',
          lang: 'EN',
          nsfw: 0,
          visitedAt: NOW,
          iconUrl: 'https://cdn.example.com/i.png',
          emoji: '🔖',
        },
      ],
    },
    NOW,
  )

  assert.ok(patch.customSites)
  assert.equal(patch.customSites.length, 3)
  assert.deepEqual(patch.customSites[0], {
    id: 'site-ok_1',
    name: 'Reader',
    url: 'https://reader.example/',
    addedAt: NOW,
    emoji: '📖',
    nsfw: true,
  })
  // Missing/invalid ids are replaced by a deterministic id derived from the URL.
  assert.match(patch.customSites[1].id, /^s[0-9a-z]+$/)
  assert.equal(patch.customSites[1].name, 'example.com')
  assert.equal('emoji' in patch.customSites[1], false)
  assert.equal('nsfw' in patch.customSites[1], false)
  assert.equal(patch.customSites[2].url, 'https://mangadex.org/')

  // The same invalid id maps to the same fallback id on a second pass.
  const again = sanitizeSettingsPatch({ customSites: [{ id: 'bad id!', url: 'https://www.example.com/path' }] }, NOW)
  assert.equal(again.customSites?.[0].id, patch.customSites[1].id)

  assert.equal(patch.bookmarks?.[0].iconUrl, 'https://cdn.example.com/i.png')
  assert.equal(patch.bookmarks?.[0].emoji, '🔖')
  assert.equal('iconUrl' in (patch.bookmarks?.[1] || {}), false)
  assert.equal('emoji' in (patch.bookmarks?.[1] || {}), false)
  assert.equal(patch.recents?.[0].iconUrl, 'https://cdn.example.com/i.png')
  assert.equal(patch.recents?.[0].emoji, '🔖')
})

test('sanitizeSettingsPatch caps customSites at the maximum', () => {
  const many = Array.from({ length: MAX_CUSTOM_SITES + 5 }, (_, i) => ({
    id: `site-${i}`,
    name: `Site ${i}`,
    url: `https://site${i}.example/`,
  }))
  const patch = sanitizeSettingsPatch({ customSites: many }, NOW)
  assert.equal(patch.customSites?.length, MAX_CUSTOM_SITES)
})

test('customSites survive export/import round-trip', () => {
  const site: CustomSite = {
    id: 'site-1',
    name: 'Reader',
    url: 'https://reader.example/',
    emoji: '📖',
    nsfw: true,
    addedAt: NOW,
  }
  const settings = baseSettings({ customSites: [site] })
  const text = exportSettingsText(settings, new Date(NOW))
  const parsed = parseSettingsFile(text)
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.deepEqual(parsed.settings.customSites, [site])
})

test('hasMeaningfulGuestData and mergeGuestSettings include customSites', () => {
  const site = (id: string, url: string): CustomSite => ({ id, name: id, url, addedAt: NOW })
  assert.equal(hasMeaningfulGuestData(baseSettings({ customSites: [site('a', 'https://a.example/')] })), true)

  const existing = baseSettings({
    customSites: [site('a', 'https://a.example/'), site('shared', 'https://shared.example/')],
  })
  const merged = mergeGuestSettings(existing, {
    customSites: [
      site('dup-url', 'https://shared.example/'),
      site('a', 'https://different-id-same-id.example/'), // colliding id gets re-keyed
      site('b', 'https://b.example/'),
    ],
  })
  assert.deepEqual(merged.customSites?.map((s) => s.url), [
    'https://a.example/',
    'https://shared.example/',
    'https://different-id-same-id.example/',
    'https://b.example/',
  ])
  const ids = merged.customSites?.map((s) => s.id) || []
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids[0], 'a')
})

test('mergeGuestSettings caps recents and keeps newest first', () => {
  const existing = baseSettings({
    recents: Array.from({ length: 8 }, (_, i) => ({
      url: `https://example.com/a${i}`,
      name: `A${i}`,
      lang: 'EN',
      nsfw: 0,
      visitedAt: `2026-01-01T00:00:${String(i).padStart(2, '0')}Z`,
    })),
  })
  const guest = Array.from({ length: 8 }, (_, i) => ({
    url: `https://example.com/g${i}`,
    name: `G${i}`,
    lang: 'EN',
    nsfw: 0,
    visitedAt: `2026-01-02T00:00:${String(i).padStart(2, '0')}Z`,
  }))
  const merged = mergeGuestSettings(existing, { recents: guest })
  assert.equal(merged.recents?.length, 10)
  assert.equal(merged.recents?.[0].url, 'https://example.com/g7')
  assert.ok(merged.recents?.every((r, i, arr) => i === 0 || Date.parse(arr[i - 1].visitedAt) >= Date.parse(r.visitedAt)))
})
