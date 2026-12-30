import assert from 'node:assert/strict'
import test from 'node:test'
import { readUpstreamText } from '../lib/server/upstream-body.ts'

test('readUpstreamText caps streamed bytes and decodes complete UTF-8', async () => {
  const response = () => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(Uint8Array.of(0xe2, 0x9c))
      controller.enqueue(Uint8Array.of(0x93))
      controller.close()
    },
  }))
  assert.equal(await readUpstreamText(response(), 3), '✓')
  await assert.rejects(readUpstreamText(response(), 2), /exceeded the size limit/)
})
