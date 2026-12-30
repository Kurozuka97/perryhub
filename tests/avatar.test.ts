import assert from 'node:assert/strict'
import test from 'node:test'

import {
  AVATAR_PRESETS,
  DEFAULT_AVATAR,
  MAX_AVATAR_VALUE_CHARS,
  isDefaultAvatar,
  isUploadedAvatar,
  resolveAvatar,
  sanitizeAvatar,
} from '../lib/avatar.ts'

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wFMAPIVfAAAAABJRU5ErkJggg=='

test('sanitizeAvatar accepts valid presets and uploaded image data URLs', () => {
  assert.equal(sanitizeAvatar('preset:fox'), 'preset:fox')
  assert.equal(sanitizeAvatar('  preset:default  '), 'preset:default')
  assert.equal(sanitizeAvatar(VALID_PNG), VALID_PNG)
  assert.equal(sanitizeAvatar('data:image/webp;base64,aGVsbG8='), 'data:image/webp;base64,aGVsbG8=')
  assert.equal(sanitizeAvatar('data:image/jpeg;base64,aGVsbG8='), 'data:image/jpeg;base64,aGVsbG8=')
})

test('sanitizeAvatar rejects unknown, malformed or oversized values', () => {
  assert.equal(sanitizeAvatar(undefined), undefined)
  assert.equal(sanitizeAvatar(123), undefined)
  assert.equal(sanitizeAvatar(''), undefined)
  assert.equal(sanitizeAvatar('   '), undefined)
  assert.equal(sanitizeAvatar('preset:nope'), undefined)
  assert.equal(sanitizeAvatar('preset:fox<script>'), undefined)
  // Unknown preset prefixes must not slip through as generic strings.
  assert.equal(sanitizeAvatar('preset:'), undefined)
  // SVG uploads are rejected (scripts inside SVGs are unsafe).
  assert.equal(sanitizeAvatar('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), undefined)
  // Only base64 payloads are accepted, not URL-encoded ones.
  assert.equal(sanitizeAvatar('data:image/png;base64,%3Csvg%3E'), undefined)
  assert.equal(sanitizeAvatar(`data:image/png;base64,${'a'.repeat(MAX_AVATAR_VALUE_CHARS)}`), undefined)
  // Whitespace anywhere in the payload is invalid base64.
  assert.equal(sanitizeAvatar('data:image/png;base64,aG Vs='), undefined)
  // Other schemes never pass.
  assert.equal(sanitizeAvatar('javascript:alert(1)'), undefined)
  assert.equal(sanitizeAvatar('http://cdn.example.com/pfp.png'), undefined)
})

test('resolveAvatar maps values to image, preset and default kinds', () => {
  assert.deepEqual(resolveAvatar(VALID_PNG), { kind: 'image', src: VALID_PNG })

  const fox = resolveAvatar('preset:fox')
  assert.equal(fox.kind, 'preset')
  if (fox.kind === 'preset') assert.equal(fox.preset.id, 'fox')

  // The default preset and every unknown value land on the default look.
  assert.equal(resolveAvatar('preset:default').kind, 'default')
  assert.equal(resolveAvatar(null).kind, 'default')
  assert.equal(resolveAvatar('preset:missing').kind, 'default')
  assert.equal(resolveAvatar('data:text/html;base64,foo').kind, 'default')
})

test('isUploadedAvatar and isDefaultAvatar classify stored values', () => {
  assert.equal(isUploadedAvatar(VALID_PNG), true)
  assert.equal(isUploadedAvatar('preset:fox'), false)
  assert.equal(isUploadedAvatar(null), false)
  assert.equal(isDefaultAvatar(null), true)
  assert.equal(isDefaultAvatar('preset:default'), true)
  assert.equal(isDefaultAvatar(undefined), true)
  assert.equal(isDefaultAvatar('preset:fox'), false)
  assert.equal(isDefaultAvatar(VALID_PNG), false)
})

test('AVATAR_PRESETS contains exactly one default and unique ids', () => {
  const ids = AVATAR_PRESETS.map((preset) => preset.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.filter((id) => id === 'default').length, 1)
  assert.equal(ids.includes('default'), true)
  // Every preset needs a gradient for the tile.
  for (const preset of AVATAR_PRESETS) {
    assert.match(preset.from, /^#[0-9a-f]{6}$/i)
    assert.match(preset.to, /^#[0-9a-f]{6}$/i)
    assert.ok(preset.label.length > 0)
  }
  assert.equal(DEFAULT_AVATAR, 'preset:default')
})
