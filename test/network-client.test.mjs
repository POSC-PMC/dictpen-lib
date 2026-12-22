import test from 'node:test'
import assert from 'node:assert/strict'
import {createNetworkClient} from '../dist/features/network/client.js'

const url = 'https://example.invalid/'
const bytes = Uint8Array.of(0, 255, 65, 0)
const response = {status: 404, headers: [['X-A', '1'], ['X-A', '2']], body: bytes.buffer, error: ''}

function fixture(overrides = {}) {
  const starts = [], closed = [], results = []
  const client = createNetworkClient({
    create: () => ({}),
    start: (...args) => starts.push(args),
    poll: () => results.length ? results.shift() : response,
    close: h => closed.push(h),
    ...overrides,
  })
  return {...client, starts, closed, results}
}

test('HTTPS preserves non-2xx, repeated headers and binary windows across poll ticks', async () => {
  const f = fixture()
  f.results.push(null)
  const req = f.request({url, method: 'POST', headers: response.headers,
    body: new DataView(bytes.buffer, 1, 2), timeoutMs: 5000, maxBytes: 99})
  assert.deepEqual(await req.promise, {status:404, headers:response.headers, body:bytes.buffer})
  assert.deepEqual(f.starts[0].slice(1), ['POST', url, 0, bytes.slice(1,3).buffer, 5000, 99, 'X-A','1','X-A','2'])
  req.cancel()
  assert.deepEqual(f.closed, [f.starts[0][0]])
})

test('request cancellation is immediate, isolated and idempotent', async () => {
  const f = fixture()
  const a = f.request({url, headers:{Accept:'text/plain'}}), b = f.request({url})
  a.cancel(); a.cancel()
  await assert.rejects(a.promise, {code:'ECLOSED'})
  await b.promise
  assert.notEqual(f.starts[0][0], f.starts[1][0])
  assert.deepEqual(f.starts[0].slice(1), ['GET', url, 0, '', 10000, 1048576, 'Accept','text/plain'])
  assert.deepEqual(f.closed, f.starts.map(args => args[0]))
})

test('invalid operation, header and numeric options never start native work', async () => {
  const f = fixture()
  for (const options of [{method:'connect'}, {headers:[['x']]}, {headers:{x:'a\r\nb'}}, {timeoutMs:NaN}, {maxBytes:-1}])
    await assert.rejects(f.request({url,...options}).promise, {code:'EINVAL'})
  assert.equal(f.starts.length, 0)
})

test('native start, poll and transport failures close exactly once', async () => {
  for (const overrides of [{start(){throw Error('EFAIL')}}, {poll(){throw Error('EFAIL')}},
    {poll:()=>({...response,error:'EFAIL'})}]) {
    const f = fixture(overrides), req = f.request({url})
    await assert.rejects(req.promise, /EFAIL/)
    req.cancel()
    assert.equal(f.closed.length, 1)
  }
})

test('TLS serializes on one handle and closes pending reads', async () => {
  const f = fixture(), s = f.createTlsSocket()
  await assert.rejects(s.read(), {code:'ENOTCONN'})
  const connecting = s.connect('example.invalid',443, 1000)
  await assert.rejects(s.write('x'), {code:'EBUSY'})
  await connecting
  await assert.rejects(s.connect('example.invalid',443), {code:'EISCONN'})
  await s.write(bytes.subarray(1,3))
  assert.deepEqual(await s.read(64,2000), bytes.buffer)
  assert.deepEqual(f.starts[0].slice(1,4), ['connect','example.invalid',443])
  assert.deepEqual(f.starts[1].slice(1,5), ['write','',0,bytes.slice(1,3).buffer])
  assert.deepEqual(f.starts[2].slice(1), ['read','',0,'',2000,64])
  const reading = s.read()
  await assert.rejects(s.read(), {code:'EBUSY'})
  s.close(); s.close()
  await assert.rejects(reading, {code:'ECLOSED'})
  await assert.rejects(s.write('x'), {code:'ECLOSED'})
  assert.equal(new Set(f.starts.map(args => args[0])).size, 1)
  assert.deepEqual(f.closed, [f.starts[0][0]])
})

test('TLS errors terminate socket and preserve native error code', async () => {
  const f = fixture(), s = f.createTlsSocket()
  f.results.push({...response,error:'ETIMEDOUT'})
  await assert.rejects(s.connect('example.invalid',443), {code:'ETIMEDOUT'})
  await assert.rejects(s.read(), {code:'ECLOSED'})
  assert.equal(f.closed.length, 1)
})
