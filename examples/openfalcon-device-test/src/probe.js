// Runs unchanged in a Falcon page or a Node fixture. SDK factories are injected
// so the Node tests do not depend on installing this example's native imports.
export async function runProbe({falcon, storage}, api) {
  const {createPenSDK, createPageScope, createOpenFalconSDK, createOpenFalconStorage, createData, createBenchmark, summarizeFrameSamples, sniffAudioHeader, SDKError} = api
  const ensure = value => { if (!value) throw new SDKError('EINTEGRITY', 'Probe assertion failed') }
  async function rejects(fn, code) {
    try { await fn() } catch (error) { ensure(error && error.code === code); return }
    throw new SDKError('EINTEGRITY', 'Expected rejection')
  }
  if (!storage || !['getStorageKeys', 'getStorage', 'setStorage'].every(name => typeof storage[name] === 'function')) {
    throw new SDKError('ENOTSUP', 'Stock storage contract unavailable')
  }
  const stock = createPenSDK({falcon, storageModule: storage})
  const keys = await storage.getStorageKeys()
  ensure(Array.isArray(keys))
  const previous = keys.includes('posc_x7p_runs') ? await stock.kv.read('posc_x7p_runs') : '0'
  ensure(typeof previous === 'string' && /^(?:0|[1-9][0-9]{0,3})$/.test(previous))
  const report = {schema: 1, run: Number(previous) + 1, device: stock.device.info(),
    openfalconNative: 'untested', checks: [], ok: false}
  async function check(name, kind, fn) {
    try { await fn(); report.checks.push({name, kind, ok: true}) }
    catch (error) { report.checks.push({name, kind, ok: false, code: error && typeof error.code === 'string' ? error.code : 'EIO'}) }
  }
  function memory() {
    const values = new Map()
    return {values, getItem(key) { return this.values.has(key) ? this.values.get(key) : null },
      setItem(key, value) { this.values.set(key, value) }, keysSync() { return Array.from(this.values.keys()) }}
  }
  await check('missing OpenFalcon injection remains unknown', 'js-contract', async () => {
    const sdk = createOpenFalconSDK()
    ensure(sdk.runtime.info() === null && sdk.runtime.capabilities() === null)
    ensure(sdk.device.info().width === null && !sdk.supports('kv.read') && !sdk.supports('network.request'))
    await rejects(() => sdk.kv.readOptional('missing'), 'ENOTSUP')
  })
  await check('construction does not call runtime', 'js-contract', () => {
    let calls = 0
    const sdk = createOpenFalconSDK({runtime: {getRuntimeInfo() { calls++; return {} }}})
    ensure(sdk.supports('runtime.info') && calls === 0)
  })
  await check('runtime fixture is live and has no defaults', 'js-contract', () => {
    let width = 321
    const sdk = createOpenFalconSDK({runtime: {getRuntimeInfo() { return {screenWidth: width} }}})
    ensure(sdk.device.info().width === 321 && sdk.device.info().height === null)
    width = 123; ensure(sdk.device.info().width === 123)
  })
  await check('declarations do not manufacture SDK capability', 'js-contract', () => {
    const sdk = createOpenFalconSDK({runtime: {getCapabilities() { return ['camera'] }}})
    const copy = sdk.runtime.capabilities(); copy.pop()
    ensure(sdk.runtime.declares('camera') === true && sdk.supports('camera') === false)
  })
  await check('memory KV preserves null empty and Unicode', 'js-contract', async () => {
    const sdk = createOpenFalconSDK({storage: memory()})
    ensure(await sdk.kv.readOptional('missing') === null)
    sdk.kv.stage('empty', ''); sdk.kv.stage('unicode', '词典笔😀')
    ensure(await sdk.kv.flush() === 2)
    ensure(await sdk.kv.read('empty') === '' && await sdk.kv.read('unicode') === '词典笔😀')
  })
  await check('memory write rejects NUL before mutation', 'js-contract', async () => {
    const module = memory(), adapter = createOpenFalconStorage(module)
    await rejects(() => adapter.setStorage('nul', 'a\0b'), 'EINVAL')
    ensure(module.values.size === 0)
  })
  await check('write readback detects silent no-op', 'js-contract', async () => {
    const adapter = createOpenFalconStorage({getItem() { return null }, setItem() {}})
    await rejects(() => adapter.setStorage('key', 'value'), 'EIO')
  })
  await check('shared memory volume preserves concurrent files', 'js-contract', async () => {
    const module = memory(), a = createOpenFalconSDK({storage: module}), b = createOpenFalconSDK({storage: module})
    ensure(createOpenFalconStorage(module) === createOpenFalconStorage(module))
    await Promise.all([a.data.writeFile('a', new Uint8Array([0, 255, 1])), b.data.writeFile('b', '中文')])
    ensure(Array.from(await b.data.readFile('a')).join(',') === '0,255,1')
    ensure(await a.data.readFile('b', 'utf8') === '中文')
  })
  await check('corrupt memory volume is not overwritten', 'js-contract', async () => {
    const module = memory(); module.values.set('pen_sdk_private_volume_v1', 'broken')
    await rejects(() => createOpenFalconSDK({storage: module}).data.writeFile('file', 'new'), 'EINTEGRITY')
    ensure(module.values.get('pen_sdk_private_volume_v1') === 'broken')
  })
  await check('page scope cancels timers and late callbacks', 'js-contract', async () => {
    const scope = createPageScope(); let calls = 0
    const late = scope.guard(() => calls++)
    scope.after(0, () => calls++); scope.dispose(); scope.dispose(); late()
    await new Promise(resolve => setTimeout(resolve, 20))
    ensure(calls === 0 && scope.closed)
  })
  await check('audio signature checks preserve byte windows and reject guesses', 'js-contract', () => {
    const bytes = new Uint8Array([0, 102, 76, 97, 67, 0])
    report.audioHeaders = {
      offsetView: sniffAudioHeader(new DataView(bytes.buffer, 1, 4)),
      truncated: sniffAudioHeader(new DataView(bytes.buffer, 1, 3)),
      aac: sniffAudioHeader(new Uint8Array([0xff, 0xf1, 0x50, 0x80])),
      encrypted: sniffAudioHeader(new Uint8Array([67, 84, 69, 78, 70, 68, 65, 77]))
    }
    ensure(report.audioHeaders.offsetView === 'flac' && report.audioHeaders.truncated === 'unknown' &&
      report.audioHeaders.aac === 'unknown' && report.audioHeaders.encrypted === 'ncm')
  })
  await check('stock logical viewport is observed', 'stock-runtime', () => {
    ensure(report.device.width > 0 && report.device.height > 0)
  })
  await check('timer observations remain separate from presentation rate', 'timer-evidence', async () => {
    const run = createBenchmark().start('blank', {samples: 4, intervalMs: 16, timeoutMs: 2000})
    const result = await run.done
    ensure(result.status === 'completed' && result.sampleCount === 4)
    // 60 is an analysis budget, not a request to modify the shared renderer.
    report.timing = summarizeFrameSamples({source: 'timer', intervalsMs: result.rawMs, targetFps: 60})
    ensure(report.timing.callbackHz > 0 && report.timing.presentationHz === null && report.timing.readbackFps === null)
  })
  await check('stock positional KV Unicode roundtrip', 'stock-storage', async () => {
    stock.kv.stage('posc_x7p_unicode', '词典笔-roundtrip')
    ensure(await stock.kv.flush() === 1)
    ensure(await stock.kv.read('posc_x7p_unicode') === '词典笔-roundtrip')
  })
  await check('stock private volume persists across entries', 'stock-storage', async () => {
    const data = createData({host: {storage}, quotaBytes: 8192})
    if (report.run === 1) {
      await data.writeFile('bytes', new Uint8Array([0, 255, 1, 128]))
      await data.writeFile('text', '持久化验证')
    }
    ensure(Array.from(await data.readFile('bytes')).join(',') === '0,255,1,128')
    ensure(await data.readFile('text', 'utf8') === '持久化验证')
  })
  report.ok = report.checks.every(result => result.ok)
  if (report.ok) {
    stock.kv.stage('posc_x7p_runs', String(report.run)); ensure(await stock.kv.flush() === 1)
  }
  ensure(await storage.setStorage('posc_x7p_report', JSON.stringify(report)) === 0)
  return report
}
