import test from 'node:test'
import assert from 'node:assert/strict'
import { createPenSDK } from '../dist/features/core/index.js'
import { configureViewport, runDeviceTest } from '../examples/device-test/src/smoke.js'

test('device example configures the viewport from injected metadata instead of a fixed model size', () => {
  for (const width of [1020,936]) {
    const calls=[]
    const core=createPenSDK({falcon:{env:{deviceWidth:width,deviceHeight:240}}})
    const info=configureViewport({setViewPort:value=>calls.push(value)},core)
    assert.deepEqual(calls,[width])
    assert.equal(info.width,width)
    assert.equal(info.height,240)
  }
})

test('device example leaves the renderer default alone when the logical width is unknown', () => {
  for (const width of [undefined,0,-1,'1020',Infinity]) {
    const calls=[]
    const core=createPenSDK({falcon:{env:{deviceWidth:width}}})
    const info=configureViewport({setViewPort:value=>calls.push(value)},core)
    assert.deepEqual(calls,[])
    assert.equal(info.width,null)
  }
})

test('device smoke calls native hello once without using storage, networking or permissions', () => {
  const forbidden=()=>{throw Error('unexpected host operation')}
  const core=createPenSDK({falcon:{env:{deviceModel:'fixture',deviceWidth:1020,deviceHeight:240},jsapi:{
    storage:{getStorage:forbidden,setStorage:forbidden},http:{request:forbidden},pm:{request:forbidden}
  }}})
  let calls=0
  const report=runDeviceTest(core,()=>{calls++;return 'helloworld target: cvi'})
  assert.equal(calls,1)
  assert.equal(report.ok,true)
  assert.equal(report.status,'helloworld target: cvi')
  assert.deepEqual(report.device,{model:'fixture',falcon:null,api:null,width:1020,height:240})
})

test('device smoke preserves unknown metadata instead of borrowing the observed S7P profile', () => {
  const report=runDeviceTest(createPenSDK(),()=> 'helloworld target: cvi')
  assert.deepEqual(report.device,{model:null,falcon:null,api:null,width:null,height:null})
})

test('device smoke reports a native call failure without losing device metadata', () => {
  const report=runDeviceTest(createPenSDK({falcon:{env:{deviceWidth:1020}}}),()=>{throw Error('native call failed')})
  assert.equal(report.ok,false)
  assert.match(report.status,/native call failed/)
  assert.equal(report.device.width,1020)
})

test('device smoke does not acknowledge malformed native replies as a successful load', () => {
  for (const reply of [undefined,0,'','hello','helloworld target: ']) {
    const report=runDeviceTest(createPenSDK(),()=>reply)
    assert.equal(report.ok,false)
    assert.match(report.status,/Error:/)
  }
})
