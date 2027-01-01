import assert from 'node:assert/strict'
import { test } from 'node:test'
import { safeNext } from '../src/safeNext.js'

test('login returns to pages of this site only', () => {
  assert.equal(safeNext('/basket'), '/basket')
  assert.equal(safeNext('/store/3?x=1#top'), '/store/3?x=1#top')
  for (const bad of [null, '', 'basket', '//evil.com', '/\\evil.com', '/\t/evil.com', 'https://evil.com', 'javascript:alert(1)']) {
    assert.equal(safeNext(bad), null, String(bad))
  }
})
