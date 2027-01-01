import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Firebase web API key comes from the deployment environment', () => {
  const firebase = read('lib/firebase.ts')
  assert.match(firebase, /process\.env\.NEXT_PUBLIC_FIREBASE_API_KEY/)
  assert.doesNotMatch(firebase, /AIza[0-9A-Za-z_-]{35}/)
})

test('CI rejects committed Google API keys and provides a build placeholder', () => {
  const workflow = read('.github/workflows/ci.yml')
  assert.match(workflow, /git grep -IlE 'AIza\[A-Za-z0-9_-\]\{35\}'/)
  assert.match(workflow, /NEXT_PUBLIC_FIREBASE_API_KEY: ci-build-placeholder/)
})

test('Firestore rules restrict settings to the owning account and validate writes', () => {
  const rules = read('firestore.rules')
  assert.match(rules, /authEmail\(\) == perryId\.lower\(\) \+ '@perryhub\.app'/)
  assert.match(rules, /fields\.hasOnly\(\[/)
  assert.match(rules, /allow get: if isSignedIn\(\);\s+allow write: if false;/)
})

test('local environment files stay ignored', () => {
  const ignore = read('.gitignore')
  assert.match(ignore, /^\.env$/m)
  assert.match(ignore, /^\.env\.\*$/m)
})
