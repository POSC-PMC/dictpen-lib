import test from 'node:test'
import assert from 'node:assert/strict'

const entry = await import('dictpen-lib/openfalcon')
const createSDK = options => {
  assert.equal(typeof entry.createOpenFalconSDK, 'function', 'public OpenFalcon SDK entry exists')
  return entry.createOpenFalconSDK(options)
}
const createStorage = module => {
  assert.equal(typeof entry.createOpenFalconStorage, 'function', 'public OpenFalcon storage adapter exists')
  return entry.createOpenFalconStorage(module)
}
function host() {
  const values = new Map()
  return {
    values,
    getItem(key) { return this.values.get(key) ?? null },
    setItem(key, value) { this.values.set(key, value) },
    keysSync() { return [...this.values.keys()] }
  }
}

test('OpenFalcon construction performs no native operations', () => {
  let calls = 0
  const sdk = createSDK({runtime: {getRuntimeInfo() { calls++; throw Error() }}, storage: host()})
  assert.equal(calls, 0)
  assert.equal(sdk.supports('runtime.info'), true)
  assert.equal(calls, 0)
})

test('missing modules preserve unknown metadata and unsupported domains', async () => {
  const sdk = createSDK()
  assert.equal(sdk.runtime.info(), null)
  assert.equal(sdk.runtime.capabilities(), null)
  assert.equal(sdk.runtime.declares('camera'), null)
  assert.deepEqual(sdk.device.info(), {model: null, falcon: null, api: null, width: null, height: null})
  assert.equal(sdk.supports('runtime.info'), false)
  assert.equal(sdk.supports('kv.read'), false)
  assert.equal(sdk.supports('data.writeFile'), false)
  assert.equal(sdk.supports('network.request'), false)
  await assert.rejects(sdk.kv.readOptional('missing'), {code: 'ENOTSUP'})
})

test('runtime reports live logical dimensions without manufacturing defaults', () => {
  let width = 936
  const sdk = createSDK({runtime: {
    getRuntimeInfo() { return {engine: 'OpenFalcon', version: '0.2.0', apiLevel: 1,
      deviceModel: 'test-device', screenWidth: width, screenHeight: 280, boardId: 'test-board'} },
    getCapabilities() { return ['storage.kv', 'camera'] }
  }})
  assert.deepEqual(sdk.device.info(), {model: 'test-device', falcon: '0.2.0', api: '1', width: 936, height: 280})
  width = 800
  assert.equal(sdk.device.info().width, 800)
  const caps = sdk.runtime.capabilities(); caps.pop()
  assert.equal(sdk.runtime.declares('camera'), true)
  assert.equal(sdk.runtime.declares('absent'), false)
  assert.equal(sdk.supports('camera'), false)
  assert.equal(sdk.runtime.info().boardId, 'test-board')
  assert.deepEqual(createSDK({runtime: {getRuntimeInfo: () => ({screenWidth: -1})}}).device.info(),
    {model: null, falcon: null, api: null, width: null, height: null})
})

test('runtime rejects malformed replies and preserves recognized errors', () => {
  assert.throws(() => createSDK({runtime: {getRuntimeInfo: () => Promise.resolve({})}}).runtime.info(), {code: 'EINTEGRITY'})
  assert.throws(() => createSDK({runtime: {getCapabilities: () => ['ok', 1]}}).runtime.capabilities(), {code: 'EINTEGRITY'})
  assert.throws(() => createSDK({runtime: {getRuntimeInfo() { throw {code: 'EACCES'} }}}).runtime.info(), {code: 'EACCES'})
  assert.throws(() => createSDK({runtime: {getRuntimeInfo() { throw Error('private details') }}}).runtime.info(), {code: 'EIO'})
})

test('OpenFalcon KV preserves missing versus empty and Unicode values', async () => {
  const storage = host(), sdk = createSDK({storage})
  assert.equal(await sdk.kv.readOptional('missing'), null)
  sdk.kv.stage('empty', '')
  sdk.kv.stage('unicode', '词典笔😀')
  assert.equal(await sdk.kv.flush(), 2)
  assert.equal(await sdk.kv.read('empty'), '')
  assert.equal(await sdk.kv.read('unicode'), '词典笔😀')
  assert.equal(storage.values.size, 2)
})

test('storage adapter is cached per module and omits unsupported operations', () => {
  const module = host()
  assert.equal(createStorage(module), createStorage(module))
  const sdk = createSDK({storage: {getItem: () => null}})
  assert.equal(sdk.supports('kv.read'), true)
  assert.equal(sdk.supports('kv.flush'), false)
  assert.equal(sdk.supports('data.readFile'), false)
})

test('OpenFalcon private volume serializes concurrent clients sharing one module', async () => {
  const storage = host(), a = createSDK({storage}), b = createSDK({storage})
  await Promise.all([a.data.writeFile('a', new Uint8Array([0, 255, 1])), b.data.writeFile('b', '中文')])
  assert.deepEqual(await b.data.readFile('a'), new Uint8Array([0, 255, 1]))
  assert.equal(await a.data.readFile('b', 'utf8'), '中文')
  assert.equal(storage.values.size, 1)
})

test('storage corruption never becomes an empty private volume', async () => {
  const storage = host()
  storage.values.set('pen_sdk_private_volume_v1', 'broken')
  await assert.rejects(createSDK({storage}).data.writeFile('a', 'new'), {code: 'EINTEGRITY'})
  assert.equal(storage.values.get('pen_sdk_private_volume_v1'), 'broken')
  await assert.rejects(createStorage({getItem: () => undefined}).getStorage('a'), {code: 'EINTEGRITY'})
  await assert.rejects(createStorage({keysSync: () => ['ok', 1]}).getStorageKeys(), {code: 'EINTEGRITY'})
})

test('write checks reject silent failure and unsafe native NUL strings', async () => {
  const storage = host(), adapter = createStorage(storage)
  await assert.rejects(adapter.setStorage('bad', 'a\0b'), {code: 'EINVAL'})
  assert.equal(storage.values.size, 0)
  await assert.rejects(createStorage({...storage, setItem() {}}).setStorage('key', 'value'), {code: 'EIO'})
  await assert.rejects(createStorage({...storage, setItem() { throw {code: 'ENOSPC'} }}).setStorage('key', 'value'), {code: 'ENOSPC'})
})

test('OpenFalcon HTTP is not enabled by its native request method', () => {
  let calls = 0
  const sdk = createSDK({runtime: {request() { calls++ }}, storage: host()})
  assert.equal(sdk.supports('network.request'), false)
  assert.equal(calls, 0)
})
