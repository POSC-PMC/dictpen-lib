import test from 'node:test'
import assert from 'node:assert/strict'
import {createNetworkClient} from '../dist/features/network/client.js'

function setup() {
  const events = [], results = []
  const native = {
    create: () => ({}), close: () => events.push(['close']),
    start: (_, ...args) => events.push(args),
    startEx: (_, ...args) => events.push(args),
    poll: () => results.shift() ?? {status:200,body:new ArrayBuffer(0),headers:[],error:''}
  }
  return {api:createNetworkClient(native), events, results}
}

test('TCP and UDP use distinct connect operations and preserve raw byte windows', async () => {
  for (const [factory, op] of [['createTcpSocket','tcp'],['createUdpSocket','udp']]) {
    const {api, events} = setup()
    assert.equal(typeof api[factory], 'function')
    const socket = api[factory]()
    await socket.connect('127.0.0.1', 443)
    await socket.write(Uint8Array.of(5,0,1).subarray(1))
    assert.equal(events[0][0],op)
    assert.deepEqual([...new Uint8Array(events[1][3])],[0,1])
    await socket.read(12)
    socket.close()
  }
})

test('HTTPS stream preserves event order, propagates callbacks and final status', async () => {
  const {api,results,events} = setup(), seen=[]
  for(const i of [1,2]) results.push({status:-1,body:Uint8Array.of(i).buffer,error:'',headers:[]})
  const res = await api.request({url:'https://example.invalid',onChunk:b=>seen.push(new Uint8Array(b)[0])}).promise
  assert.deepEqual(seen,[1,2]); assert.equal(res.status,200); assert.equal(events.at(-1)[0],'close')
})

test('stream callback failure rejects and releases the native handle', async () => {
  const {api,results,events} = setup()
  results.push({status:-1,body:new ArrayBuffer(1)})
  await assert.rejects(api.request({url:'https://example.invalid',onChunk(){throw Error('consumer')}}).promise,/consumer/)
  assert.equal(events.at(-1)[0],'close')
})

test('a slow async sink delays the next poll and its failure ends the request', async () => {
  const {api,results,events} = setup()
  results.push({status:-1,body:new ArrayBuffer(1)}, {status:-1,body:new ArrayBuffer(2)})
  let resume, started
  const gate = new Promise(resolve=>{resume=resolve})
  const first = new Promise(resolve=>{started=resolve})
  const task = api.request({url:'https://example.invalid',async onChunk(chunk) {
    started(); await gate
    if(chunk.byteLength===1) throw Error('async consumer')
  }})
  await first
  await new Promise(resolve=>setTimeout(resolve,30))
  assert.equal(results.length,1)
  resume()
  await assert.rejects(task.promise,/async consumer/)
  assert.equal(events.at(-1)[0],'close')
})

test('consumer time counts against the stream deadline', async () => {
  const {api,results} = setup()
  results.push({status:-1,body:new ArrayBuffer(1)})
  const task = api.request({url:'https://example.invalid',timeoutMs:100,onChunk:()=>new Promise(()=>{})})
  await assert.rejects(task.promise,{code:'ETIMEDOUT'})
})

test('mTLS options are separate from headers and invalid identities fail before I/O', async () => {
  const {api, events} = setup(), url='https://example.invalid'
  await assert.rejects(api.request({url,identity:{cert:'dummy'}}).promise,{code:'EINVAL'})
  assert.equal(events.length,0)
  const identity={cert:'demo-cert',key:'demo-key'}
  await api.request({url,identity,headers:{Accept:'text/plain'}}).promise
  assert.deepEqual(events[0].slice(6),['demo-cert','demo-key',0,'Accept','text/plain'])
  const tls=api.createTlsSocket(identity)
  await tls.connect('example.invalid',443);tls.close()
  assert.deepEqual(events[2].slice(6),['demo-cert','demo-key',0])
})
