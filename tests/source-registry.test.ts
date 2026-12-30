import assert from 'node:assert/strict'
import test from 'node:test'

import {
  expandAllowedHostVariants,
  getAllowedProxyHosts,
  registerAllowedProxyHost,
} from '../lib/server/source-registry.ts'

test('expandAllowedHostVariants includes apex aliases for common same-site subdomains', () => {
  assert.deepEqual(
    [...expandAllowedHostVariants('wp.comicskingdom.com')].sort(),
    ['comicskingdom.com', 'wp.comicskingdom.com', 'www.comicskingdom.com'],
  )
})

test('expandAllowedHostVariants includes www alias for apex hosts', () => {
  assert.deepEqual(
    [...expandAllowedHostVariants('phoenixscans.com')].sort(),
    ['phoenixscans.com', 'www.phoenixscans.com'],
  )
})

test('getAllowedProxyHosts accepts both repo formats, skips malformed entries and caches hosts', async () => {
  const fetchMock: typeof fetch = async (input) => {
    const url = String(input)
    const data = url.includes('/keiyoushi/extensions/')
      ? { extensionList: { extensions: [{ sources: [{ homeUrl: 'https://reader.example.net' }] }] } }
      : [
        null,
        { sources: { baseUrl: 'https://invalid.example' } },
        {
          sources: [null, { baseUrl: 42 }, { baseUrl: 'https://wp.comicskingdom.com' }],
        },
      ]
    return Response.json(data)
  }

  const hosts = await getAllowedProxyHosts(fetchMock)
  assert.equal(hosts.has('reader.example.net'), true)
  assert.equal(hosts.has('wp.comicskingdom.com'), true)
  assert.equal(hosts.has('comicskingdom.com'), true)
  assert.equal(hosts.has('invalid.example'), false)

  registerAllowedProxyHost('reader.example.com')
  assert.equal((await getAllowedProxyHosts(fetchMock)).has('reader.example.com'), true)
})
