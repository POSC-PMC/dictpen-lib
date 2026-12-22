import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash, randomBytes} from 'node:crypto'

const {webSocketFactory} = await import(process.env.PENSDK_WS_TEST_MODULE || '../dist/features/network/websocket.js')
const url = 'wss://example.com:8443/chat?k=a%20b'
const ab = bytes => Uint8Array.from(bytes).buffer
const sha = s => ab(createHash('sha1').update(s).digest())
const nonce = Buffer.from('the sample nonce')
const upgrade = 'HTTP/1.1 101 Switching Protocols\r\nUpgrade: WebSocket\r\nConnection: keep-alive, Upgrade\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n'
function fixture(reply = upgrade, random = n => ab(n === 16 ? nonce : randomBytes(n))) {
  const writes = [], chunks = [Buffer.from(reply)], connections = []
  let closed = 0
  const tls = {
    async connect(...args) { connections.push(args) },
    async write(data) { writes.push(Buffer.from(data)) },
    async read() { return ab(chunks.shift() || []) },
    close() { closed++ }
  }
  const ws = webSocketFactory(() => tls, random, sha)()
  return {ws,tls,writes,chunks,connections,closed:()=>closed}
}

function unmask(frame, code) {
  assert.equal(frame[0], 128 + code)
  assert.ok(frame[1] & 128)
  let n = frame[1] & 127, i = 2
  if (n === 126) { n = frame.readUInt16BE(i); i += 2 }
  else if (n === 127) { n = Number(frame.readBigUInt64BE(i)); i += 8 }
  assert.equal(frame.length, i + 4 + n)
  return frame.subarray(i + 4).map((v,j)=>v ^ frame[i + j%4])
}

test('WSS RFC6455 nonce, split upgrade, coalesced frames, UTF-8 continuation, ping and peer close', async () => {
  const f = fixture()
  const rest = f.chunks.shift()
  const text = Buffer.from('笔𐀀')
  f.chunks.push(rest.subarray(0,-2),Buffer.concat([rest.subarray(-2),Buffer.from([1,2,text[0]])]),
    [text[1],137,2,1,2,128,5,...text.subarray(2),138,0,130,2,255,0,136,2,3,232])
  await f.ws.connect(url)
  assert.deepEqual(f.connections[0].slice(0,2),['example.com',8443])
  assert.match(f.writes[0].toString(),/^GET \/chat\?k=a%20b HTTP\/1.1\r\nHost: example.com:8443\r\n/)
  assert.match(f.writes[0].toString(),/Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n/)
  assert.equal(await f.ws.receive(),'笔𐀀')
  assert.deepEqual([...unmask(f.writes[1],10)],[1,2])
  assert.deepEqual(await f.ws.receive(),ab([255,0]))
  assert.equal(await f.ws.receive(),null)
  assert.deepEqual([...unmask(f.writes[2],8)],[3,232])
  await f.ws.close()
  assert.equal(f.closed(),1)
})

test('WSS masks every frame; short, extended and 64-bit encoded lengths round-trip', async () => {
  const calls=[]
  const f=fixture(upgrade,n=>{ calls.push(n);return ab(n===16?nonce:randomBytes(n)) })
  await f.ws.connect('wss://[::1]?a')
  assert.match(f.writes[0].toString(),/GET \/\?a HTTP\/1.1\r\nHost: \[::1\]/)
  await f.ws.send('词典𐀀')
  assert.equal(unmask(f.writes[1],1).toString(),'词典𐀀')
  for(const size of [0,125,126,65535,65536]) {
    const data = ab(randomBytes(size))
    await f.ws.send(data)
    const frame = f.writes.at(-1)
    assert.deepEqual(unmask(frame,2),Buffer.from(data))
    const header = frame.subarray(0,frame.length-size-4)
    header[1] &= 127
    f.chunks.push(header)
    for(let i=0;i<size;i+=8192) f.chunks.push(new Uint8Array(data,i,Math.min(8192,size-i)))
    assert.deepEqual(await f.ws.receive(),data)
  }
  await f.ws.close(); await f.ws.close()
  assert.deepEqual([...unmask(f.writes.at(-1),8)],[3,232])
  assert.deepEqual(calls,[16,4,4,4,4,4,4,4])
})

test('WSS rejects plaintext, credentials, malformed authorities and request injection before TLS', async () => {
  for (const u of ['ws://host','wss://a:b@host','wss://host:0','wss://host:65536','wss:///path','wss://host#x','wss://host/\r\nFake: a','wss://host/a b','wss://host\\x']) {
    const f=fixture()
    await assert.rejects(f.ws.connect(u),{code:'EINVAL'})
    assert.equal(f.connections.length,0)
  }
})

test('WSS rejects invalid upgrade replies, unsolicited extensions, protocols and overlong headers', async () => {
  for(const reply of [upgrade.replace('101','200'),upgrade.replace('s3p','S3p'),upgrade.replace(', Upgrade',', NotUpgrade'),
    upgrade.replace('WebSocket\r','other\r'),upgrade.replace('Upgrade:', ' Upgrade:'),upgrade.replace('101 ','1010 '),
    ...['Sec-WebSocket-Accept: bogus','Sec-WebSocket-Extensions: permessage-deflate','Sec-WebSocket-Protocol: foo','bad header'].map(h=>upgrade.slice(0,-2)+h+'\r\n\r\n'),
    'x'.repeat(16385)]) {
    const f=fixture(reply)
    await assert.rejects(f.ws.connect(url))
    assert.equal(f.closed(),1)
  }
})

test('WSS rejects invalid opcodes, lengths, masks, RSV, fragmentation, close codes and malformed UTF-8',async()=>{
  for(const frame of [[131,0],[193,0],[129,128],[128,0],[9,0],[137,126],[1,0,130,0],[129,126,0,1],
    [130,127,128,0,0,0,0,0,0,0],[130,127,0,0,0,0,0,0,255,255],[130,127,0,0,0,0,0,16,0,1],
    [136,1,0],[136,2,3,237],[136,3,3,232,255],[129,2,192,128],[129,3,237,160,128],[129,1,240],[]]) {
    const f=fixture(); await f.ws.connect(url);f.chunks.push(frame)
    await assert.rejects(f.ws.receive())
    assert.equal(f.closed(),1)
    await assert.rejects(f.ws.send('x'),{code:'ECLOSED'})
  }
})

test('WSS aggregate timeout and explicit close invalidate pending reads, overlapping sends fail',async()=>{
  const f=fixture();await f.ws.connect(url)
  let resolve
  f.tls.read = () => new Promise(r=>{resolve=r})
  const waiting=f.ws.receive()
  await assert.rejects(f.ws.send('x'),{code:'EBUSY'})
  await f.ws.close();resolve(ab([129,1,65]))
  await assert.rejects(waiting,{code:'ECLOSED'})
  const g=fixture();await g.ws.connect(url)
  g.tls.read=async()=>{await new Promise(r=>setTimeout(r,10));return ab([129,1,65])}
  await assert.rejects(g.ws.receive(2),{code:'ETIMEDOUT'})
  assert.equal(g.closed(),1)
})

test('WSS validates random source and enforces outbound UTF-8 and message bounds',async()=>{
  const bad=fixture(upgrade,()=>ab([0]))
  await assert.rejects(bad.ws.connect(url))
  assert.equal(bad.writes.length,0)
  for(const data of ['\ud800',new ArrayBuffer(1048577)]) {
    const f=fixture();await f.ws.connect(url)
    await assert.rejects(f.ws.send(data));await f.ws.close()
  }
})

test('WSS concurrent teardown emits one close without interrupting its write',async()=>{
  const f=fixture(); await f.ws.connect(url)
  await Promise.all([f.ws.close(),f.ws.close()])
  assert.equal(f.closed(),1)
  assert.equal(f.writes.length,2)
})

test('WSS valid frame already buffered cannot complete after immediate close',async()=>{
  const f=fixture(Buffer.concat([Buffer.from(upgrade),Buffer.from([129,1,65])]))
  await f.ws.connect(url)
  const read=f.ws.receive()
  await f.ws.close()
  await assert.rejects(read,{code:'ECLOSED'})
})
