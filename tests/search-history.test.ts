import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MAX_RECENT_SEARCHES,
  addRecentSearch,
  clearRecentSearches,
  loadRecentSearches,
  normalizeSearchQuery,
  removeRecentSearch,
  sanitizeRecentSearches,
  saveRecentSearches,
} from '../lib/search-history.ts'

test('normalizeSearchQuery trims, collapses whitespace and caps length', () => {
  assert.equal(normalizeSearchQuery('  solo   leveling  '), 'solo leveling')
  assert.equal(normalizeSearchQuery('   '), '')
  assert.equal(normalizeSearchQuery('a'.repeat(100)).length, 60)
})

test('addRecentSearch puts newest first and de-duplicates case-insensitively', () => {
  let list: string[] = []
  list = addRecentSearch(list, 'Solo Leveling')
  list = addRecentSearch(list, 'One Piece')
  list = addRecentSearch(list, '  solo   LEVELING ')
  assert.deepEqual(list, ['solo LEVELING', 'One Piece'])

  list = addRecentSearch(list, '   ')
  assert.deepEqual(list, ['solo LEVELING', 'One Piece'])
})

test('addRecentSearch caps the list at MAX_RECENT_SEARCHES', () => {
  let list: string[] = []
  for (let i = 0; i < MAX_RECENT_SEARCHES + 4; i++) list = addRecentSearch(list, `query ${i}`)
  assert.equal(list.length, MAX_RECENT_SEARCHES)
  assert.equal(list[0], `query ${MAX_RECENT_SEARCHES + 3}`)
})

test('removeRecentSearch removes case-insensitively without touching others', () => {
  const list = ['Solo Leveling', 'One Piece', 'Berserk']
  assert.deepEqual(removeRecentSearch(list, 'solo leveling'), ['One Piece', 'Berserk'])
  assert.deepEqual(removeRecentSearch(list, 'Missing'), list)
})

test('sanitizeRecentSearches ignores junk and duplicates', () => {
  assert.deepEqual(sanitizeRecentSearches(null), [])
  assert.deepEqual(
    sanitizeRecentSearches(['  Berserk ', 42, '', 'berserk', 'One Piece', 'ONE PIECE', null]),
    ['Berserk', 'One Piece'],
  )
  assert.equal(sanitizeRecentSearches(Array.from({ length: 20 }, (_, i) => `q${i}`)).length, MAX_RECENT_SEARCHES)
})

test('saveRecentSearches / loadRecentSearches round-trip through safe storage', () => {
  saveRecentSearches(['Berserk', 'berserk', '  Vinland   Saga ', ''])
  assert.deepEqual(loadRecentSearches(), ['Berserk', 'Vinland Saga'])
  saveRecentSearches([])
  assert.deepEqual(loadRecentSearches(), [])
})

test('clearRecentSearches wipes the saved list', () => {
  saveRecentSearches(['Berserk', 'One Piece'])
  assert.deepEqual(loadRecentSearches(), ['Berserk', 'One Piece'])
  clearRecentSearches()
  assert.deepEqual(loadRecentSearches(), [])
})
