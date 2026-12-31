import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MIN_ACCENT_CONTRAST,
  accentContrastOnDark,
  accentInkFor,
  applyAccent,
  ensureReadableAccent,
  normalizeAccent,
  normalizeHexColor,
  parseAccent,
  relativeLuminance,
  resolveAccent,
} from '../lib/accent.ts'
import { ACCENT_OPTIONS } from '../lib/types.ts'

test('parseAccent accepts presets, legacy ids and custom hex colours', () => {
  for (const option of ACCENT_OPTIONS) {
    assert.equal(parseAccent(option.id), option.id)
    assert.equal(parseAccent(` ${option.id.toUpperCase()} `), option.id)
  }
  // Legacy preset ids migrate to the current palette.
  assert.equal(parseAccent('teal'), 'blue')
  assert.equal(parseAccent('orange'), 'tangerine')
  assert.equal(parseAccent('violet'), 'lilac')
  // Custom colours normalize case and expand shorthand.
  assert.equal(parseAccent('#FF6B9D'), '#ff6b9d')
  assert.equal(parseAccent(' #AbC '), '#aabbcc')
  assert.equal(parseAccent('#123456'), '#123456')
  // Junk is rejected; normalizeAccent falls back to the default.
  for (const bad of ['', '   ', 'pink', '#12', '#12345', '#1234567', '#gggggg', 'red', null, undefined, 42]) {
    assert.equal(parseAccent(bad as string | null | undefined), null)
    assert.equal(normalizeAccent(bad as string | null | undefined), 'blue')
  }
  assert.equal(normalizeHexColor('#ABCDEF'), '#abcdef')
  assert.equal(normalizeHexColor('#abc'), '#aabbcc')
  assert.equal(normalizeHexColor('abcdef'), null)
})

test('resolveAccent exposes canonical value, RGB channels and readable ink', () => {
  const blue = resolveAccent('blue')
  assert.equal(blue.value, 'blue')
  assert.equal(blue.hex, '#5B8CFF')
  assert.equal(blue.rgb, '91 140 255')
  assert.equal(blue.custom, false)
  assert.equal(blue.ink, '#060812')

  const custom = resolveAccent('#FF6B9D')
  assert.equal(custom.value, '#ff6b9d')
  assert.equal(custom.hex, '#ff6b9d')
  assert.equal(custom.rgb, '255 107 157')
  assert.equal(custom.custom, true)
  assert.equal(custom.ink, accentInkFor('#ff6b9d'))

  // Unknown values fall back to Perry Blue.
  assert.deepEqual(resolveAccent('nope'), blue)
})

test('preset accents and bright custom colours stay readable on the dark canvas', () => {
  for (const option of ACCENT_OPTIONS) {
    assert.ok(
      accentContrastOnDark(option.color) >= MIN_ACCENT_CONTRAST,
      `${option.id} should pass contrast`,
    )
    assert.equal(resolveAccent(option.id).hex, option.color)
  }
  // White text on a dark custom colour is selected automatically.
  assert.equal(accentInkFor('#1e3a8a'), '#ffffff')
  // Near-black custom colours are lightened until contrast passes.
  const lifted = ensureReadableAccent('#000000')
  assert.notEqual(lifted, '#000000')
  assert.ok(accentContrastOnDark(lifted) >= MIN_ACCENT_CONTRAST)
  const resolved = resolveAccent('#000000')
  assert.equal(resolved.hex, lifted)
  assert.equal(resolved.value, lifted)
  assert.ok(accentContrastOnDark(resolved.hex) >= MIN_ACCENT_CONTRAST)
  // Readable colours are returned unchanged.
  assert.equal(ensureReadableAccent('#FF6B9D'), '#ff6b9d')
  assert.ok(relativeLuminance('#ffffff') > relativeLuminance('#000000'))
})

test('applyAccent writes CSS variables and dataset onto the root element', () => {
  const props = new Map<string, string>()
  const root = {
    style: { setProperty: (name: string, value: string) => props.set(name, value) },
    dataset: {} as Record<string, string>,
  } as unknown as HTMLElement

  const applied = applyAccent(root, '#3DD6E8')
  assert.equal(applied.hex, '#3dd6e8')
  assert.equal(props.get('--accent-rgb'), '61 214 232')
  assert.equal(props.get('--accent-ink'), accentInkFor('#3dd6e8'))
  assert.equal(root.dataset.accent, 'custom')

  applyAccent(root, 'lilac')
  assert.equal(props.get('--accent-rgb'), '181 140 255')
  assert.equal(props.get('--accent-ink'), '#0b0614')
  assert.equal(root.dataset.accent, 'lilac')
})
