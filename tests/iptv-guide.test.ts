import test from 'node:test'
import assert from 'node:assert/strict'
import { nowAndNext } from '../lib/iptv-guide.ts'
import { parseXmlTv } from '../lib/server/xmltv.ts'

test('XMLTV listings use channel IDs, account for time zones and preserve title text', () => {
  const now = Date.parse('2026-12-31T10:30:00Z')
  const guide = parseXmlTv(`<?xml version="1.0"?>
    <!DOCTYPE tv SYSTEM "xmltv.dtd">
    <tv>
      <programme channel="news" start="20261231110000 +0000" stop="20261231113000 +0000"><title><![CDATA[Next <Live>]]></title></programme>
      <programme channel="news" start="20261231050000 -0500" stop="20261231060000 -0500"><title>News &amp; Weather</title><title lang="es">Noticias</title></programme>
      <programme channel="news" start="20261231090000" stop="20261231100000"><title>Already ended</title></programme>
      <programme channel="news" start="20261231150000" stop="20261231160000"><title>Outside the window</title></programme>
      <programme channel="news" start="invalid" stop="20261231103000"><title>Invalid time</title></programme>
      <programme channel="__proto__" start="20261231100000" stop="20261231110000"><title>Safe key</title></programme>
    </tv>`, now)
  assert.equal(guide.news.length, 2)
  assert.equal(guide.__proto__[0].title, 'Safe key')
  const { current, next } = nowAndNext(guide.news, now)
  assert.equal(current?.title, 'News & Weather')
  assert.equal(current?.start, Date.parse('2026-12-31T10:00:00Z'))
  assert.equal(next?.title, 'Next <Live>')
  assert.equal(nowAndNext(guide.news, current!.end).current?.title, next?.title)
})

test('the guide never presents a future or expired programme as on now', () => {
  const programmes = [{ title: 'Past', start: 0, end: 10 }, { title: 'Future', start: 20, end: 30 }]
  assert.deepEqual(nowAndNext(programmes, 10), { current: undefined, next: programmes[1] })
  assert.deepEqual(nowAndNext(programmes, 30), { current: undefined, next: undefined })
  assert.throws(() => parseXmlTv('<tv><programme></tv>', 0))
})
