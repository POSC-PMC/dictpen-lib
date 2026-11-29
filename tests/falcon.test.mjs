import test from 'node:test'
import assert from 'node:assert/strict'
import { createFalconSDK } from '../packages/sdk/falcon.js'

test('mounts optional domains without importing device modules or touching storage at startup',async()=>{
  const entries=new Map(), writes=[]
  const storage={async getStorageInfo(){return {keys:[...entries.keys()]}},async getStorage({key}){return {data:entries.get(key)}},async setStorage({key,data}){writes.push(key);entries.set(key,data)}}
  const sdk=createFalconSDK({falcon:{jsapi:{storage}}})
  assert.equal(sdk.supports('media.camera.capture'),false)
  assert.equal(sdk.supports('data.writeFile'),true)
  assert.equal(sdk.supports('data.diskCapacity'),false)
  assert.deepEqual(writes,[])
  await sdk.data.writeFile('welcome','hi');assert.equal(await sdk.data.readFile('welcome','utf8'),'hi');assert.equal(writes.length,1)
  const unknown=createFalconSDK();assert.equal(unknown.supports('data.readFile'),false)
})
