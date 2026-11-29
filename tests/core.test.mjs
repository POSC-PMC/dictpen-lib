import test from 'node:test'
import assert from 'node:assert/strict'
import { createCore, createViewport, createPageScope } from '../packages/sdk/core.js'

const code = code => error => error.code === code

test('unconfigured host: no fabricated profile or native fallback', () => {
  const sdk = createCore()
  assert.equal(sdk.device.info().model, null)
  assert.equal(sdk.supports('native.challenge'), false)
  assert.throws(() => sdk.native.challenge(4), code('ENOTSUP'))
  assert.throws(() => sdk.native.challenge(-1), code('EINVAL'))
  assert.equal(sdk.supports('constructor'), false)
})

test('native result must be a uint32, host failures do not leak details', () => {
  assert.equal(createCore({native:{challenge: () => 4294967295}}).native.challenge(1), 4294967295)
  assert.throws(() => createCore({native:{challenge: () => null}}).native.challenge(0), code('EIO'))
  assert.throws(() => createCore({native:{challenge: () => { throw Error('private') }}}).native.challenge(0), e => e.code === 'EIO' && !e.message.includes('private'))
})

test('viewport letterboxes without distortion, rejects margins and supports calibrated raw mapping', () => {
  const v = createViewport({width: 936,height: 280,designWidth: 400,designHeight: 200})
  assert.deepEqual(v.toScreen(200,100), {x:468,y:140})
  assert.deepEqual(v.fromScreen(468,140), {x:200,y:100})
  assert.equal(v.fromScreen(0,0), null)
  assert.throws(() => v.toRaw(468,140), code('ENOTSUP'))
  const pen = createViewport({width:936,height:280,designWidth:936,designHeight:280,rawMatrix:[0,1,0,-1,0,936]})
  assert.deepEqual(pen.toRaw(14,20),{x:20,y:922})
  assert.throws(() => pen.toRaw(936,280),code('EINVAL'))
  const vertical = createViewport({width:280,height:936,designWidth:280,designHeight:936})
  assert.equal(vertical.orientation,'portrait')
})

test('page resource cleanup is idempotent, LIFO, and ignores obsolete callbacks', () => {
  const page=createPageScope(), calls=[]
  page.on('show', () => calls.push('shown')); page.emit('show'); page.emit('show')
  page.on('unload', () => calls.push('unloaded'))
  page.own(() => calls.push('a')); page.own(() => {calls.push('b');throw Error()})
  const late=page.guard(() => calls.push('late'))
  page.dispose(); page.dispose(); late(); page.emit('show')
  assert.deepEqual(calls,['shown','unloaded','b','a'])
  assert.throws(() => page.own(() => {}),code('ECLOSED'))
})

test('hot paths, including diagnostics, never invoke storage; only flush persists', async () => {
  const writes=[]; let reads=0
  const sdk=createCore({falcon:{jsapi:{storage:{getStorage(){reads++;return {data:'old'}},setStorage(v){writes.push(v)}}}}})
  for(let i=0;i<1000;i++){sdk.kv.stage('demo',String(i));sdk.diagnostics.record('EIO');sdk.device.info()}
  assert.equal(sdk.kv.peek('demo'),'999'); assert.equal(reads,0); assert.deepEqual(writes,[])
  assert.equal(sdk.diagnostics.snapshot().length,32)
  assert.throws(() => sdk.diagnostics.record('secret_token'),code('EINVAL'))
  assert.equal(await sdk.kv.flush(),1); assert.deepEqual(writes,[{key:'demo',data:'999'}])
  assert.equal(await sdk.kv.read('demo'),'old');assert.equal(reads,1)
})

test('KV cannot overwrite the private volume, or acknowledge explicit backend failure',async()=>{
  const sdk=createCore({falcon:{jsapi:{storage:{setStorage:()=>({success:false})}}}})
  assert.throws(()=>sdk.kv.stage('pen_sdk_private_volume_v1','bad'),code('EINVAL'))
  sdk.kv.stage('font','large');await assert.rejects(sdk.kv.flush(),code('EIO'));assert.equal(sdk.kv.peek('font'),'large')
})

test('a newer staged value survives in-flight flush; failures remain retryable',async()=>{
  let release, fail=true;const values=[]
  const sdk=createCore({falcon:{jsapi:{storage:{setStorage({data}){values.push(data);if(fail)return Promise.reject(Error());return new Promise(r=>{release=r})}}}}})
  sdk.kv.stage('key','first'); await assert.rejects(sdk.kv.flush(),code('EIO'))
  fail=false; const pending=sdk.kv.flush(); sdk.kv.stage('key','next'); await assert.rejects(sdk.kv.flush(),code('EBUSY'))
  release();assert.equal(await pending,1);assert.equal(sdk.kv.peek('key'),'next')
  const second=sdk.kv.flush();release();await second;assert.deepEqual(values,['first','first','next'])
})
