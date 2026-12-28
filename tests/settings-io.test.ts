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
import type { RecentSource, UserSettings } from '../lib/types.ts'

const NOW = '2026-01-02T03:04:05.000Z'

function baseSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    showNSFW: false,
    prefLang: 'all',
    dnsProvider: 'none',
    bookmarks: [],
    recents: [],
    accent: 'teal',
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
      accent: 'violet',
      dnsProvider: 'https://dns.google/resolve',
      prefLang: 'EN',
      updatedAt: '2000-01-01T00:00:00.000Z',
      hacker: 'nope',
    },
    NOW,
  )
  assert.deepEqual(patch, {
    showNSFW: true,
    amoled: true,
    preferExternal: true,
    accent: 'violet',
    dnsProvider: 'https://dns.google/resolve',
    prefLang: 'EN',
  })
  assert.equal('updatedAt' in patch, false)
})

test('sanitizeSettingsPatch rejects invalid accent, dns and language values', () => {
  const patch = sanitizeSettingsPatch(
    { accent: 'pink', dnsProvider: 'https://evil.example/dns', prefLang: 'en us!' },
    NOW,
  )
  assert.deepEqual(patch, {})
  assert.deepEqual(sanitizeSettingsPatch(null), {})
  assert.deepEqual(sanitizeSettingsPatch([]), {})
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
    accent: 'orange',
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
  const result = parseSettingsFile(JSON.stringify({ accent: 'violet', bookmarks: [] }))
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.settings, { accent: 'violet', bookmarks: [] })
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
  assert.equal(hasMeaningfulGuestData(baseSettings({ accent: 'teal', prefLang: 'all', dnsProvider: 'none' })), false)
  assert.equal(hasMeaningfulGuestData(baseSettings({ accent: 'orange' })), true)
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
    accent: 'violet',
    amoled: true,
    prefLang: 'JP',
    bookmarks: [{ url: 'https://example.com/account', name: 'Account', lang: 'EN', nsfw: 0, addedAt: NOW }],
    recents: [{ url: 'https://example.com/shared', name: 'Shared', lang: 'EN', nsfw: 0, visitedAt: '2026-01-01T00:00:00Z', visits: 2, note: 'Ch. 10' }],
    iptvFavorites: ['https://example.com/account.m3u8'],
  })
  const guest: SettingsPatch = {
    accent: 'orange',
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

  // Logging into an existing account keeps the account's appearance prefs.
  const keepAccount = mergeGuestSettings(existing, guest)
  assert.equal(keepAccount.accent, 'violet')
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
  assert.equal(guestWins.accent, 'orange')
  assert.equal(guestWins.amoled, false)
  assert.equal(guestWins.showNSFW, true)
  assert.equal(guestWins.prefLang, 'JP')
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
