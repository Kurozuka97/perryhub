import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MIN_ICON_DIMENSION,
  SITE_ICON_SIZES,
  getFaviconUrls,
  getIconCandidates,
  getIconUrlFallbacks,
  getPkgIconUrls,
  hostnameOf,
  isFaviconUrl,
  isLowResolutionIcon,
  monogramFor,
  monogramPaletteFor,
  normalizeIconUrl,
  siteIconRadius,
} from '../lib/site-icon.ts'

test('getPkgIconUrls derives official, fork and fallback CDN icon paths', () => {
  const manga = getPkgIconUrls('eu.kanade.tachiyomi.extension.en.mangadex')
  assert.equal(
    manga[0],
    'https://cdn.jsdelivr.net/gh/keiyoushi/extensions-source@main/src/en/mangadex/res/mipmap-xxxhdpi/ic_launcher.png',
  )
  assert.ok(manga.includes('https://raw.githubusercontent.com/Kareadita/tach-extension/repo/icon/eu.kanade.tachiyomi.extension.en.mangadex.png'))
  assert.ok(manga.includes('https://raw.githubusercontent.com/yuzono/anime-repo/repo/icon/eu.kanade.tachiyomi.animeextension.en.mangadex.png'))
  assert.ok(manga.includes('https://cdn.jsdelivr.net/gh/Kohi-den/extensions-source@main/src/en/mangadex/res/mipmap-xxxhdpi/ic_launcher.png'))
  assert.ok(manga.includes('https://cdn.jsdelivr.net/gh/cuong-tran/aniyomi-extensions@main/src/en/mangadex/res/mipmap-xxxhdpi/ic_launcher.png'))
  assert.ok(manga.includes('https://cdn.jsdelivr.net/gh/salmanbappi/sb-extensions-source@master/src/en/mangadex/res/mipmap-xxxhdpi/ic_launcher.png'))
  // Non-English packages also try the fork's English folder (e.g. hi.animesalt → en/animesalt).
  assert.ok(manga.includes('https://cdn.jsdelivr.net/gh/salmanbappi/sb-extensions-source@master/src/en/mangadex/res/mipmap-xxxhdpi/ic_launcher.png'))

  const anime = getPkgIconUrls('eu.kanade.tachiyomi.animeextension.all.animeonsen')
  assert.deepEqual(anime, [
    'https://raw.githubusercontent.com/yuzono/anime-repo/repo/icon/eu.kanade.tachiyomi.animeextension.all.animeonsen.png',
    'https://cdn.jsdelivr.net/gh/Kohi-den/extensions-source@main/src/all/animeonsen/res/mipmap-xxxhdpi/ic_launcher.png',
    'https://cdn.jsdelivr.net/gh/cuong-tran/aniyomi-extensions@main/src/all/animeonsen/res/mipmap-xxxhdpi/ic_launcher.png',
    'https://cdn.jsdelivr.net/gh/salmanbappi/sb-extensions-source@master/src/all/animeonsen/res/mipmap-xxxhdpi/ic_launcher.png',
    'https://cdn.jsdelivr.net/gh/salmanbappi/sb-extensions-source@master/src/en/animeonsen/res/mipmap-xxxhdpi/ic_launcher.png',
  ])

  const hindi = getPkgIconUrls('eu.kanade.tachiyomi.extension.hi.animesalt')
  assert.ok(hindi.includes('https://cdn.jsdelivr.net/gh/salmanbappi/sb-extensions-source@master/src/en/animesalt/res/mipmap-xxxhdpi/ic_launcher.png'))
  assert.equal(hindi.some((url) => url.includes('sb-extensions-source@master/src/hi/animesalt/res/mipmap-xxxhdpi/ic_launcher.png')), true)

  assert.deepEqual(getPkgIconUrls(undefined), [])
  assert.deepEqual(getPkgIconUrls('com.example.other'), [])
  assert.deepEqual(getPkgIconUrls('eu.kanade.tachiyomi.extension.en.bad/slug'), [])
  assert.deepEqual(getPkgIconUrls('eu.kanade.tachiyomi.extension.en.extra.parts'), [])
})

test('getIconUrlFallbacks mirrors dead Mangayomi icon hosts and upgrades http', () => {
  // Dead m2k3a repo → fork mirror + its .unused archive for dart icons.
  assert.deepEqual(
    getIconUrlFallbacks('https://raw.githubusercontent.com/m2k3a/mangayomi-extensions/main/dart/anime/src/en/gogoanime/icon.png'),
    [
      'https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/main/dart/anime/src/en/gogoanime/icon.png',
      'https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/main/.unused/dart/anime/src/en/gogoanime/icon.png',
    ],
  )
  assert.deepEqual(
    getIconUrlFallbacks('https://raw.githubusercontent.com/m2k3a/mangayomi-extensions/main/javascript/icon/all.annasarchive.png'),
    ['https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/main/javascript/icon/all.annasarchive.png'],
  )
  assert.deepEqual(
    getIconUrlFallbacks('https://raw.githubusercontent.com/entityJY/mangayomi-extensions-eJ/main/javascript/icon/en.webnoveltranslations.png'),
    ['https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/main/javascript/icon/en.webnoveltranslations.png'],
  )
  // Dead branch on the gato404 repo → `main`, where the icons still live.
  assert.deepEqual(
    getIconUrlFallbacks('https://raw.githubusercontent.com/gato404/kegareta-sauces/bbranchNamee/dart/manga/multisrc/madara/src/mangakitsune/icon.png'),
    ['https://raw.githubusercontent.com/gato404/kegareta-sauces/main/dart/manga/multisrc/madara/src/mangakitsune/icon.png'],
  )
  // http:// icons are upgraded to https so they load on the https app.
  assert.deepEqual(getIconUrlFallbacks('http://ffzy.tv/template/default/img/favicon.png'), [
    'https://ffzy.tv/template/default/img/favicon.png',
  ])
  assert.deepEqual(getIconUrlFallbacks('https://cdn.example.com/icon.png'), [])
  assert.deepEqual(getIconUrlFallbacks(undefined), [])
})

test('normalizeIconUrl accepts only absolute https URLs', () => {
  assert.equal(normalizeIconUrl('  https://cdn.example.com/i.png  '), 'https://cdn.example.com/i.png')
  assert.equal(normalizeIconUrl('http://cdn.example.com/i.png'), null)
  assert.equal(normalizeIconUrl('javascript:alert(1)'), null)
  assert.equal(normalizeIconUrl('/relative.png'), null)
  assert.equal(normalizeIconUrl(''), null)
  assert.equal(normalizeIconUrl(null), null)
})

test('hostnameOf extracts lowercased http(s) hostnames', () => {
  assert.equal(hostnameOf('https://WWW.MangaDex.org/en/'), 'www.mangadex.org')
  assert.equal(hostnameOf('mangadex.org'), null)
  assert.equal(hostnameOf('ftp://example.com'), null)
  assert.equal(hostnameOf(undefined), null)
})

test('getFaviconUrls returns only the Google S2 favicon (no placeholder-prone DDG)', () => {
  assert.deepEqual(getFaviconUrls('mangadex.org'), [
    'https://www.google.com/s2/favicons?domain=mangadex.org&sz=128',
  ])
  assert.deepEqual(getFaviconUrls('localhost'), [])
  assert.deepEqual(getFaviconUrls('printer.local'), [])
  assert.deepEqual(getFaviconUrls('barename'), [])
  assert.deepEqual(getFaviconUrls(''), [])
})

test('getIconCandidates orders explicit iconUrl, fallbacks, package icons, then favicons', () => {
  const candidates = getIconCandidates({
    iconUrl: 'https://cdn.example.com/icon.png',
    pkg: 'eu.kanade.tachiyomi.extension.en.mangadex',
    url: 'https://mangadex.org/',
  })
  assert.equal(candidates[0], 'https://cdn.example.com/icon.png')
  assert.ok(candidates.some((url) => url.includes('keiyoushi/extensions-source')))
  assert.equal(candidates[candidates.length - 1], 'https://www.google.com/s2/favicons?domain=mangadex.org&sz=128')
  assert.equal(candidates.some((url) => url.includes('icons.duckduckgo.com')), false)

  // Dead m2k3a iconUrl falls through to the fork mirror before pkg/favicon URLs.
  const mirrored = getIconCandidates({
    iconUrl: 'https://raw.githubusercontent.com/m2k3a/mangayomi-extensions/main/javascript/icon/all.annasarchive.png',
    url: 'https://annas-archive.li',
  })
  assert.equal(mirrored[0], 'https://raw.githubusercontent.com/m2k3a/mangayomi-extensions/main/javascript/icon/all.annasarchive.png')
  assert.equal(mirrored[1], 'https://raw.githubusercontent.com/mangayomi-forked/mangayomi-extensions/main/javascript/icon/all.annasarchive.png')
  assert.equal(mirrored[mirrored.length - 1], 'https://www.google.com/s2/favicons?domain=annas-archive.li&sz=128')

  // http iconUrl is upgraded to https; non-https explicit icons are otherwise dropped.
  const upgraded = getIconCandidates({
    iconUrl: 'http://ffzy.tv/template/default/img/favicon.png',
    url: 'https://ffzy.tv',
  })
  assert.equal(upgraded[0], 'https://ffzy.tv/template/default/img/favicon.png')

  // De-duplicates and drops non-image http URLs.
  const deduped = getIconCandidates({
    iconUrl: 'http://cdn.example.com/icon.png',
    url: 'https://example.com',
    host: 'EXAMPLE.com',
  })
  assert.deepEqual(deduped, [
    'https://cdn.example.com/icon.png',
    'https://www.google.com/s2/favicons?domain=example.com&sz=128',
  ])
})

test('size ladder and radius clamp keep tile geometry consistent', () => {
  assert.deepEqual(SITE_ICON_SIZES, { chip: 20, row: 42, card: 44, hero: 64 })
  assert.equal(siteIconRadius(20), 8)
  assert.equal(siteIconRadius(42), 10)
  assert.equal(siteIconRadius(44), 11)
  assert.equal(siteIconRadius(64), 15)
  assert.equal(siteIconRadius(200), 24)
  assert.equal(siteIconRadius(0), 8)
  assert.equal(siteIconRadius(Number.NaN), 8)
})

test('isLowResolutionIcon rejects tiny favicons but not unknown sizes', () => {
  assert.equal(MIN_ICON_DIMENSION, 32)
  assert.equal(isLowResolutionIcon(16), true)
  assert.equal(isLowResolutionIcon(31), true)
  assert.equal(isLowResolutionIcon(32), false)
  assert.equal(isLowResolutionIcon(128), false)
  assert.equal(isLowResolutionIcon(0), false)
  assert.equal(isLowResolutionIcon(Number.NaN), false)
})

test('isFaviconUrl detects Google S2 and DuckDuckGo favicon candidates only', () => {
  assert.equal(isFaviconUrl('https://www.google.com/s2/favicons?domain=mangadex.org&sz=128'), true)
  assert.equal(isFaviconUrl('https://google.com/s2/favicons?domain=example.com'), true)
  assert.equal(isFaviconUrl('https://icons.duckduckgo.com/ip3/example.com.ico'), true)
  assert.equal(isFaviconUrl('https://cdn.example.com/icon.png'), false)
  assert.equal(isFaviconUrl('https://raw.githubusercontent.com/keiyoushi/extensions-source@main/icon.png'), false)
  assert.equal(isFaviconUrl(undefined), false)
  assert.equal(isFaviconUrl('not a url'), false)
})

test('monogramFor produces two-letter initials for single and multi-word names', () => {
  assert.equal(monogramFor('My Manga Reader'), 'MM')
  assert.equal(monogramFor('mangadex.org'), 'MO')
  assert.equal(monogramFor('MangaDex'), 'MA')
  assert.equal(monogramFor('  a  '), 'A')
  assert.equal(monogramFor('漫画'), '漫画')
  assert.equal(monogramFor(''), '?')
  assert.equal(monogramFor('!!!'), '?')
})

test('monogramPaletteFor is deterministic, case-insensitive and uses a 14% fill', () => {
  const a = monogramPaletteFor('mangadex.org')
  const b = monogramPaletteFor('  MangaDex.org  ')
  assert.deepEqual(a, b)
  assert.match(a.foreground, /^#[0-9a-f]{6}$/)
  assert.equal(a.background, `${a.foreground}24`)

  // Different hosts spread across the palette instead of collapsing to one colour.
  const colors = new Set(
    ['a.com', 'b.com', 'c.com', 'd.com', 'e.com', 'f.com', 'g.com', 'h.com'].map(
      (host) => monogramPaletteFor(host).foreground,
    ),
  )
  assert.ok(colors.size > 1)
})
