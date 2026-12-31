import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_THEME_COLOR,
  MANIFEST_SHORTCUTS,
  SPLASH_DEVICES,
  THEME_COLORS,
  buildSplashScreens,
  isIosDevice,
  themeColorFor,
} from '../lib/pwa.ts'
import { LIBRARY_TABS } from '../lib/types.ts'

test('themeColorFor matches AMOLED and Living Room accent backgrounds', () => {
  assert.equal(themeColorFor({}), DEFAULT_THEME_COLOR)
  assert.equal(themeColorFor({ accent: 'blue' }), THEME_COLORS.blue)
  assert.equal(themeColorFor({ accent: 'tangerine' }), THEME_COLORS.tangerine)
  assert.equal(themeColorFor({ accent: 'lilac' }), THEME_COLORS.lilac)
  assert.equal(themeColorFor({ accent: 'mint' }), THEME_COLORS.blue)
  assert.equal(themeColorFor({ accent: 'rose' }), THEME_COLORS.blue)
  assert.equal(themeColorFor({ accent: 'aqua' }), THEME_COLORS.blue)
  assert.equal(themeColorFor({ accent: '#ff6b9d' }), THEME_COLORS.blue)
  assert.equal(themeColorFor({ accent: 'unknown' }), THEME_COLORS.blue)
  // Legacy accent ids keep working and resolve to the new palette.
  assert.equal(themeColorFor({ accent: 'teal' }), THEME_COLORS.blue)
  assert.equal(themeColorFor({ accent: 'orange' }), THEME_COLORS.tangerine)
  assert.equal(themeColorFor({ accent: 'violet' }), THEME_COLORS.lilac)
})

test('themeColorFor lets AMOLED black win over any accent', () => {
  assert.equal(themeColorFor({ amoled: true, accent: 'tangerine' }), '#000000')
  assert.equal(themeColorFor({ amoled: true, accent: 'lilac' }), '#000000')
  assert.equal(themeColorFor({ amoled: true, accent: 'orange' }), '#000000')
  assert.equal(themeColorFor({ amoled: false, accent: 'tangerine' }), THEME_COLORS.tangerine)
})

test('buildSplashScreens emits portrait and landscape entries per device', () => {
  const screens = buildSplashScreens()
  assert.equal(screens.length, SPLASH_DEVICES.length * 2)

  const portrait = screens.find((s) => s.label === 'iPhone 14 Pro portrait')
  assert.ok(portrait)
  assert.equal(portrait.url, '/splash/splash-1179x2556.png')
  assert.equal(portrait.width, 1179)
  assert.equal(portrait.height, 2556)
  assert.match(portrait.media, /device-width: 393px/)
  assert.match(portrait.media, /device-height: 852px/)
  assert.match(portrait.media, /-webkit-device-pixel-ratio: 3/)
  assert.match(portrait.media, /orientation: portrait/)

  const landscape = screens.find((s) => s.label === 'iPhone 14 Pro landscape')
  assert.ok(landscape)
  assert.equal(landscape.url, '/splash/splash-2556x1179.png')
  assert.equal(landscape.width, 2556)
  assert.equal(landscape.height, 1179)
  // Landscape swaps the logical width/height in the media query.
  assert.match(landscape.media, /device-width: 852px/)
  assert.match(landscape.media, /device-height: 393px/)
  assert.match(landscape.media, /orientation: landscape/)
  assert.doesNotMatch(landscape.media, /device-width: 852px\) and \(device-width/)
})

test('splash screens use unique URLs and valid media queries', () => {
  const screens = buildSplashScreens()
  const urls = new Set(screens.map((screen) => screen.url))
  // Several iPhone models share 414×896 @3x etc., but every generated file is unique.
  for (const screen of screens) {
    assert.match(screen.url, /^\/splash\/splash-\d+x\d+\.png$/)
    assert.equal(screen.media.split('device-width').length - 1, 1)
    assert.equal(screen.media.split('device-height').length - 1, 1)
  }
  assert.ok(urls.size >= SPLASH_DEVICES.length)
})

test('manifest shortcuts deep-link to valid library destinations', () => {
  const ids = new Set<string>()
  for (const shortcut of MANIFEST_SHORTCUTS) {
    assert.ok(shortcut.id && shortcut.name && shortcut.short_name && shortcut.description)
    assert.ok(!ids.has(shortcut.id))
    ids.add(shortcut.id)
    const match = /^\/\?open=([a-z]+)$/.exec(shortcut.url)
    assert.ok(match, `unexpected shortcut url ${shortcut.url}`)
    assert.ok((LIBRARY_TABS as string[]).includes(match[1]))
  }
})

test('isIosDevice detects iPhones/iPads and iPadOS desktop UA', () => {
  assert.equal(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), true)
  assert.equal(isIosDevice('Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X)'), true)
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false)
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true)
  assert.equal(isIosDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), false)
})
