import test from 'node:test'
import assert from 'node:assert/strict'
import * as http from '../dist/features/http/index.js'

function parser(options = {}) {
  assert.equal(typeof http.createSseParser, 'function', 'public SSE parser exists')
  const events = []
  return {events, stream: http.createSseParser({onEvent: event => events.push(event), ...options})}
}
const message = (data, id = '') => ({event: 'message', data, id})

test('SSE dispatches data only after a blank line, joining multiple data fields', () => {
  const {stream, events} = parser()
  stream.push(': comment\nunknown: ignored\nevent: delta\nid: 42\ndata: first\ndata:  second\n')
  assert.deepEqual(events, [])
  stream.push('\ndata:\n\n')
  assert.deepEqual(events, [{event: 'delta', data: 'first\n second', id: '42'}, message('', '42')])
})

test('SSE has identical results at every split of BOM and mixed line endings', () => {
  const input = '\ufeffid: 汉字\r\ndata: 第一行\rdata: 😀\n\revent: second\ndata: next\r\n\r\n'
  const expected = [message('第一行\n😀', '汉字'), {event: 'second', data: 'next', id: '汉字'}]
  for (let split = 0; split <= input.length; split++) {
    const {stream, events} = parser()
    stream.push(input.slice(0, split))
    stream.push(input.slice(split))
    stream.finish()
    assert.deepEqual(events, expected, `split ${split}`)
  }
  const {stream, events} = parser()
  for (const char of input.split('')) stream.push(char)
  stream.finish()
  assert.deepEqual(events, expected)
})

test('SSE strips BOM only at the first code unit of nonempty input', () => {
  const {stream, events} = parser()
  stream.push('')
  stream.push('\ufeffdata: ok\n\n\ufeffdata: ignored\n\ndata: \ufeffkept\n\n')
  assert.deepEqual(events, [message('ok'), message('\ufeffkept')])
})

test('SSE persists id, ignores NUL ids and accepts an empty id reset', () => {
  const {stream, events} = parser()
  stream.push('id: previous\n\nid: bad\0id\ndata: one\n\nevent: unused\n\ndata: two\n\nid\ndata: three\n\n')
  assert.deepEqual(events, [message('one', 'previous'), message('two', 'previous'), message('three')])
})

test('SSE retry metadata persists only valid safe nonnegative decimal integers', () => {
  const {stream, events} = parser()
  stream.push('retry: 0015\n\ndata: one\n\nretry: -1\nretry: 1.5\nretry:  2\nretry: 9007199254740992\ndata: two\n\nretry: 0\ndata: three\n\n')
  assert.deepEqual(events, [{...message('one'), retry: 15}, {...message('two'), retry: 15}, {...message('three'), retry: 0}])
})

test('SSE keeps DONE as ordinary data and ignores unknown fields without data', () => {
  const {stream, events} = parser()
  stream.push('event: x\nid: 1\n:comment\nunknown\n\ndata: [DONE]\n\n')
  assert.deepEqual(events, [message('[DONE]', '1')])
})

test('SSE finish discards unterminated lines and events and closes the stream', () => {
  for (const tail of ['data: lost', 'data: lost\n', 'data: lost\r', 'data: lost\r\n', 'event: x\n']) {
    const {stream, events} = parser()
    stream.push('data: kept\n\n' + tail)
    stream.finish()
    assert.deepEqual(events, [message('kept')])
    assert.throws(() => stream.push('data: late\n\n'), {code: 'ECLOSED'})
    assert.throws(() => stream.finish(), {code: 'ECLOSED'})
    stream.close()
  }
})

test('SSE close discards pending state and is idempotent', () => {
  const {stream, events} = parser()
  stream.push('data: pending\n')
  stream.close()
  stream.close()
  assert.deepEqual(events, [])
  assert.throws(() => stream.push(''), {code: 'ECLOSED'})
})

test('SSE line limit counts UTF-16 code units and rejects across chunks', () => {
  const {stream, events} = parser({maxLineChars: 7})
  stream.push('data: a\n\n')
  stream.push('data: ')
  assert.throws(() => stream.push('😀\n\n'), {code: 'ENOSPC'})
  assert.deepEqual(events, [message('a')])
  assert.throws(() => stream.push('data: b\n\n'), {code: 'ECLOSED'})
})

test('SSE event limit includes comments and unknown lines but excludes terminators and initial BOM', () => {
  const {stream, events} = parser({maxEventChars: 12})
  stream.push('\ufeffdata:a\r\ndata:b\r\n\r\n')
  assert.deepEqual(events, [message('a\nb')])
  stream.push(':12345\nxxx')
  assert.throws(() => stream.push('xxxx\n'), {code: 'ENOSPC'})
  assert.throws(() => stream.finish(), {code: 'ECLOSED'})
})

test('SSE validates configuration and refuses non-text input without coercion', () => {
  assert.equal(typeof http.createSseParser, 'function')
  for (const options of [undefined, null, [], {}, {onEvent: 1}, {onEvent() {}, maxLineChars: 0},
    {onEvent() {}, maxLineChars: 1048577}, {onEvent() {}, maxEventChars: Infinity},
    {onEvent() {}, maxEventChars: 1.5}, {onEvent() {}, maxEventChars: '20'}]) {
    assert.throws(() => http.createSseParser(options), {code: 'EINVAL'})
  }
  for (const value of [undefined, null, 1, {}, new Uint8Array([65])]) {
    const {stream} = parser()
    assert.throws(() => stream.push(value), {code: 'EINVAL'})
    assert.throws(() => stream.push(''), {code: 'ECLOSED'})
  }
})

test('SSE callback failures close the parser before propagating a sanitized error', () => {
  let count = 0
  const {stream} = parser({onEvent() { count++; throw new Error('private backend message') }})
  assert.throws(() => stream.push('data:a\n\ndata:b\n\n'), error => error.code === 'EIO' && !error.message.includes('private'))
  assert.equal(count, 1)
  assert.throws(() => stream.push(''), {code: 'ECLOSED'})
})

test('SSE reentrant push or finish fails closed even when callback catches it', () => {
  for (const operation of ['push', 'finish']) {
    let stream, count = 0
    ;({stream} = parser({onEvent() {
      count++
      assert.throws(() => operation === 'push' ? stream.push('data:nested\n\n') : stream.finish(), {code: 'EBUSY'})
    }}))
    stream.push('data:first\n\ndata:second\n\n')
    assert.equal(count, 1)
    assert.throws(() => stream.push(''), {code: 'ECLOSED'})
  }
})

test('SSE callback may close the stream without delivering remaining input', () => {
  let stream, count = 0
  ;({stream} = parser({onEvent() { count++; stream.close() }}))
  stream.push('data:first\n\ndata:second\n\n')
  assert.equal(count, 1)
  assert.throws(() => stream.finish(), {code: 'ECLOSED'})
})
