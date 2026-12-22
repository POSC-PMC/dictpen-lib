import test from 'node:test'
import assert from 'node:assert/strict'

const moduleUrl = new URL(process.env.PENSDK_UTF8_MODULE || '../dist/features/http/universal/utf8.js', import.meta.url)
const utf8 = await import(moduleUrl.href).catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND' && error.url === moduleUrl.href) return {}
  throw error
})
const bytes = (...values) => Uint8Array.from(values)
function decoder(options) {
  assert.equal(typeof utf8.createUtf8Decoder, 'function', 'incremental UTF-8 factory exists')
  return utf8.createUtf8Decoder(options)
}
function closed(instance) {
  assert.throws(() => instance.push(bytes()), {code: 'ECLOSED'})
  assert.throws(() => instance.finish(), {code: 'ECLOSED'})
  instance.close()
  instance.close()
}

test('UTF-8 preserves ASCII NUL and BOM without browser globals', () => {
  const instance = decoder()
  assert.equal(instance.push(bytes(0, 65, 0x7f, 0xef, 0xbb, 0xbf)), '\0A\x7f\ufeff')
  assert.equal(instance.finish(), '')
  closed(instance)
})

test('UTF-8 decodes every partition of mixed two/three/four-byte characters', () => {
  const input = bytes(0x41, 0xc2, 0xa2, 0xe4, 0xb8, 0xad, 0xf0, 0x9f, 0x98, 0x80)
  for (let mask = 0; mask < 1 << (input.length - 1); mask++) {
    const instance = decoder(), output = []
    let start = 0
    for (let at = 1; at < input.length; at++) {
      if (mask & (1 << (at - 1))) {
        output.push(instance.push(input.subarray(start, at)))
        assert.equal(instance.push(bytes()), '')
        start = at
      }
    }
    output.push(instance.push(input.subarray(start)), instance.finish())
    assert.equal(output.join(''), 'A¢中😀', `partition ${mask}`)
  }
})

test('UTF-8 emits complete characters before an incomplete suffix', () => {
  const instance = decoder()
  assert.equal(instance.push(bytes(0x61, 0xf0, 0x9f)), 'a')
  assert.equal(instance.push(bytes(0x98)), '')
  assert.equal(instance.push(bytes(0x80, 0x62)), '😀b')
  assert.equal(instance.finish(), '')
})

test('UTF-8 respects ArrayBuffer, typed view and DataView byte windows', () => {
  const backing = bytes(0xff, 0xe4, 0xb8, 0xad, 0xff)
  const before = backing.slice()
  for (const input of [backing.subarray(1, 4), new DataView(backing.buffer, 1, 3), bytes(0xe4, 0xb8, 0xad).buffer]) {
    const instance = decoder({maxBytes: 3})
    assert.equal(instance.push(input), '中')
    assert.equal(instance.finish(), '')
  }
  const words = new Uint16Array([0x4141, 0x4141])
  const instance = decoder({maxBytes: 2})
  assert.equal(instance.push(new Uint16Array(words.buffer, 2, 1)), 'AA')
  assert.equal(instance.finish(), '')
  assert.deepEqual(backing, before)
})

test('UTF-8 rejects malformed encodings and stays closed after the first failure', () => {
  for (const input of [
    [0x80], [0xbf], [0xc0, 0x80], [0xc1, 0xbf], [0xc2, 0x41],
    [0xe0, 0x80, 0x80], [0xe0, 0x9f, 0xbf], [0xed, 0xa0, 0x80], [0xed, 0xbf, 0xbf],
    [0xf0, 0x80, 0x80, 0x80], [0xf0, 0x8f, 0xbf, 0xbf], [0xf4, 0x90, 0x80, 0x80],
    [0xf5, 0x80, 0x80, 0x80], [0xf8], [0xfe], [0xff], [0xe2, 0x82, 0x20]
  ]) {
    for (let split = 0; split <= input.length; split++) {
      const instance = decoder()
      assert.throws(() => {
        instance.push(Uint8Array.from(input.slice(0, split)))
        instance.push(Uint8Array.from(input.slice(split)))
        instance.finish()
      }, {code: 'EINTEGRITY'}, `${input} split ${split}`)
      closed(instance)
    }
  }
})

test('UTF-8 validates restricted second bytes without waiting for the full sequence', () => {
  for (const [lead, invalid] of [[0xe0, 0x9f], [0xed, 0xa0], [0xf0, 0x8f], [0xf4, 0x90]]) {
    const instance = decoder()
    assert.equal(instance.push(bytes(lead)), '')
    assert.throws(() => instance.push(bytes(invalid)), {code: 'EINTEGRITY'})
    closed(instance)
  }
})

test('UTF-8 accepts Unicode boundary scalar values', () => {
  const instance = decoder()
  assert.equal(instance.push(bytes(0xc2, 0x80, 0xdf, 0xbf, 0xe0, 0xa0, 0x80,
    0xed, 0x9f, 0xbf, 0xee, 0x80, 0x80, 0xef, 0xbf, 0xbf,
    0xf0, 0x90, 0x80, 0x80, 0xf4, 0x8f, 0xbf, 0xbf)),
    '\u0080\u07ff\u0800\ud7ff\ue000\uffff\ud800\udc00\udbff\udfff')
  assert.equal(instance.finish(), '')
})

test('UTF-8 rejects incomplete sequences at EOF and supports empty streams', () => {
  for (const input of [[0xc2], [0xe4], [0xe4, 0xb8], [0xf0], [0xf0, 0x9f], [0xf0, 0x9f, 0x98]]) {
    const instance = decoder()
    assert.equal(instance.push(Uint8Array.from(input)), '')
    assert.throws(() => instance.finish(), {code: 'EINTEGRITY'})
    closed(instance)
  }
  const empty = decoder()
  assert.equal(empty.finish(), '')
  closed(empty)
})

test('UTF-8 enforces cumulative byte budgets including unfinished prefixes', () => {
  const exact = decoder({maxBytes: 3})
  assert.equal(exact.push(bytes(0xe4)), '')
  assert.equal(exact.push(bytes(0xb8, 0xad)), '中')
  assert.equal(exact.push(bytes()), '')
  assert.equal(exact.finish(), '')
  const limited = decoder({maxBytes: 3})
  limited.push(bytes(0xe4))
  assert.throws(() => limited.push(bytes(0xb8, 0xad, 65)), {code: 'ENOSPC'})
  closed(limited)
  const safe = decoder({maxBytes: Number.MAX_SAFE_INTEGER})
  assert.equal(safe.push(bytes(65)), 'A')
  safe.close()
})

test('UTF-8 defaults to a one MiB budget across many emitted chunks', () => {
  const instance = decoder(), block = new Uint8Array(4096).fill(65)
  for (let at = 0; at < 256; at++) assert.equal(instance.push(block), 'A'.repeat(4096))
  assert.throws(() => instance.push(bytes(65)), {code: 'ENOSPC'})
  closed(instance)
})

test('UTF-8 validates configuration and refuses implicit byte conversions', () => {
  for (const options of [null, [], 4, {maxBytes: 0}, {maxBytes: -1}, {maxBytes: 1.5},
    {maxBytes: Infinity}, {maxBytes: NaN}, {maxBytes: Number.MAX_SAFE_INTEGER + 1}, {maxBytes: null}]) {
    assert.throws(() => decoder(options), {code: 'EINVAL'})
  }
  for (const input of [null, [], 'A', {buffer: new ArrayBuffer(1)}, 65]) {
    const instance = decoder()
    assert.throws(() => instance.push(input), {code: 'EINVAL'})
    closed(instance)
  }
})

test('UTF-8 close discards an unfinished suffix and never reopens', () => {
  const instance = decoder()
  instance.push(bytes(0xf0, 0x9f, 0x98))
  instance.close()
  closed(instance)
})
