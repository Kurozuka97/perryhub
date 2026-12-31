import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function readText(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8')
}

test('app version stays in sync across package.json, package-lock.json and the service worker', () => {
  const pkg = JSON.parse(readText('../package.json')) as { version: string }
  const lock = JSON.parse(readText('../package-lock.json')) as {
    version: string
    packages: Record<string, { version?: string }>
  }
  const sw = readText('../public/sw.js')
  const match = /const VERSION = '([^']+)'/.exec(sw)
  assert.ok(match, 'service worker should declare a cache VERSION')

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages['']?.version, pkg.version)
  // Cache names include the app version so every bump invalidates old shells.
  assert.ok(
    match[1].includes(pkg.version),
    `sw.js VERSION "${match[1]}" should include app version ${pkg.version}`,
  )
})
