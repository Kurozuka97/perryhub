import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { resyncSearchCaret, scheduleSearchCaretResync } from '../lib/search-caret.ts'

function readText(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8')
}

const SEARCH_SCREENS = [
  '../components/HomeScreen.tsx',
  '../components/LibraryScreen.tsx',
  '../components/IPTVTab.tsx',
] as const

test('search inputs never sit inside a glass/backdrop-filtered shell', () => {
  for (const file of SEARCH_SCREENS) {
    const source = readText(file)
    assert.match(
      source,
      /className="search-shell (?![^"]*\bglass\b)[^"]*"/,
      `${file}: search-shell must not also apply .glass`,
    )
    assert.ok(
      source.includes('onFocus={(e) => scheduleSearchCaretResync(e.currentTarget)}'),
      `${file}: search input should resync the iOS caret on focus`,
    )
    assert.ok(
      source.includes('style={{ fontSize: 16 }}'),
      `${file}: search input should keep the 16px iOS no-zoom font size`,
    )
  }
})

test('sticky search dock and search shells avoid backdrop blur', () => {
  const css = readText('../app/globals.css')
  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {`)
    assert.ok(start >= 0, `${selector} rule should exist`)
    return css.slice(start, css.indexOf('}', start))
  }

  const dock = rule('.search-dock')
  assert.doesNotMatch(dock, /backdrop-filter|blur\(/)
  assert.ok(!css.includes('.search-dock::before'), 'dock must not layer a blurred pseudo-element behind inputs')

  const shell = rule('.search-shell')
  assert.match(shell, /backdrop-filter:\s*none/)
  assert.match(shell, /min-width:\s*0/)
  assert.doesNotMatch(shell, /blur\(/)

  const focus = rule('.search-shell:focus-within')
  assert.match(focus, /border-color:\s*rgba\(255,\s*255,\s*255,/)
  assert.doesNotMatch(focus, /accent/)
})

test('Home and Library search bars are pinned outside the scroller, never sticky inside it', () => {
  for (const file of ['../components/HomeScreen.tsx', '../components/LibraryScreen.tsx'] as const) {
    const source = readText(file)
    assert.doesNotMatch(
      source,
      /search-dock[^"`\n]*sticky/,
      `${file}: search dock should not be position: sticky inside the scroller`,
    )
  }
})

test('Library search clears immediately instead of waiting for the debounce', () => {
  const source = readText('../components/LibraryScreen.tsx')
  assert.match(
    source,
    /const handleSearchChange = \(value: string\) => \{\s*setSearchInput\(value\)\s*if \(!value\.trim\(\)\) setSearch\(''\)\s*\}/,
  )
  assert.match(
    source,
    /const trimmed = searchInput\.trim\(\)\s*if \(!trimmed\) \{\s*setSearch\(''\)\s*return\s*\}/,
  )
})

test('search caret helpers are no-ops outside the browser', () => {
  const fakeInput = {} as HTMLInputElement
  assert.equal(resyncSearchCaret(fakeInput), undefined)
  assert.equal(scheduleSearchCaretResync(fakeInput), undefined)
})
