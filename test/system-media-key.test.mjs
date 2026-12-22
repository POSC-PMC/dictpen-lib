import test from 'node:test'
import assert from 'node:assert/strict'
import * as media from '../dist/features/media/index.js'

function encode(value) {
  assert.equal(typeof media.encodeSystemMediaKey, 'function', 'public system media key encoder exists')
  return media.encodeSystemMediaKey(value)
}
function decode(value) {
  assert.equal(typeof media.decodeSystemMediaKey, 'function', 'public system media key decoder exists')
  return media.decodeSystemMediaKey(value)
}
const identity = { albumKey: 'session-1', source: 'my_app', trackId: 'song', position: 0 }

test('system media key round trips Unicode and escaped separators', () => {
  const input = { albumKey: '专辑~一', source: 'a/b', trackId: '曲目%?~', position: 12 }
  const key = encode(input)
  assert.equal(key, 'sp1~%E4%B8%93%E8%BE%91%7E%E4%B8%80~a%2Fb~%E6%9B%B2%E7%9B%AE%25%3F%7E~12')
  assert.deepEqual(decode(key), input)
  assert.deepEqual(decode(encode(identity)), identity)
  assert.equal(encode({ ...identity, position: Number.MAX_SAFE_INTEGER }), 'sp1~session-1~my_app~song~9007199254740991')
})

test('system media key decoder rejects malformed foreign and noncanonical identity', () => {
  for (const key of [null, {}, '', 'sp2~a~b~c~0', 'sp1~a~b~c', 'sp1~a~b~c~0~extra',
    'sp1~%~b~c~0', 'sp1~%ED%A0%80~b~c~0', 'sp1~~b~c~0', 'sp1~a~~c~0', 'sp1~a~b~~0',
    'sp1~a~b~c~-1', 'sp1~a~b~c~01', 'sp1~a~b~c~1.5', 'sp1~a~b~c~1e2',
    'sp1~a~b~c~9007199254740992', 'sp1~a~b~c~Infinity', 'sp1~a~b~c~ 0',
    'sp1~a~b~%00~0', 'sp1~a~b~\ud800~0', 'sp1~a~b~\udfff~0', 'sp1~a~b~c\n~0', 'sp1~a~b~c~0\n', `sp1~${'a'.repeat(4100)}~b~c~0`]) {
    assert.equal(decode(key), null, String(key))
  }
})

test('system media key encoder refuses coercion invalid text and oversized keys', () => {
  for (const input of [null, [], {}, { ...identity, albumKey: '' }, { ...identity, source: 2 },
    { ...identity, trackId: '\ud800' }, { ...identity, trackId: 'a\0b' },
    { ...identity, position: '0' }, { ...identity, position: -1 }, { ...identity, position: -0 },
    { ...identity, position: Infinity }, { ...identity, position: 1.1 },
    { ...identity, position: Number.MAX_SAFE_INTEGER + 1 }, { ...identity, trackId: '笔'.repeat(500) }]) {
    assert.throws(() => encode(input), { code: 'EINVAL' })
  }
})

test('decoded identity is a new value and is not ownership or playback proof', () => {
  const key = encode(identity)
  const first = decode(key)
  first.source = 'other_app'
  assert.deepEqual(decode(key), identity)
  assert.equal(decode('sp1~a~b~%7e~0').trackId, '~')
})
