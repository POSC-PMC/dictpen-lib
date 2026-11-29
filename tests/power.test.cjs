'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const root = path.resolve(__dirname, '../features/power/x7p')
const dir = path.join(root, 'libs')
const filename = 'libjsapi_pensdk_power.so'
const api = () => import('../features/power/universal/power.js')
const hasCode = expected => error => error.code === expected && error.name === 'SDKError'

test('percent-only binding is explicit, lazy and reads once per call', async () => {
  const { createPower } = await api()
  let count = 0
  const power = createPower({ readPercent() { return [0, 58, 100][count++] } })
  assert.deepEqual(Object.keys(power), ['readPercent'])
  assert.equal(count, 0)
  assert.throws(() => power.readPercent('/sys/other'), hasCode('EINVAL'))
  assert.equal(count, 0)
  assert.deepEqual([power.readPercent(), power.readPercent(), power.readPercent()], [0, 58, 100])
  assert.equal(count, 3)
})

test('no port, missing data or denied read never yield a fallback battery level', async () => {
  const { createPower } = await api()
  for (const native of [undefined, {}, { getInfo() { return { batteryPercent: 66 } } },
    { readPercent() { throw Error('private path') } }, { readPercent() { throw { code: 'ENOTSUP' } } }]) {
    assert.throws(() => createPower(native).readPercent(), e => hasCode('ENOTSUP')(e) && !e.message.includes('private'))
  }
  assert.throws(() => createPower({ readPercent() { throw { code: 'EINTEGRITY' } } }).readPercent(), hasCode('EINTEGRITY'))
})

test('JS boundary accepts integers only, does not coerce, clamp or infer charging', async () => {
  const { createPower } = await api()
  for (const value of [-1, 101, 0.1, NaN, Infinity, '42', null, true, { percent: 1 }, Promise.resolve(1)]) {
    assert.throws(() => createPower({ readPercent: () => value }).readPercent(), hasCode('EINTEGRITY'))
  }
})

test('native reader checks the fixed path, bounded complete tokens, cleanup and failures', t => {
  const cc = process.env.CC || ['clang', 'gcc', 'cc'].find(c => spawnSync(c, ['--version']).status === 0)
  if (!cc) return t.skip('host C compiler unavailable; set CC to run reader fixtures')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pensdk-power-test-'))
  try {
    const binary = path.join(work, process.platform === 'win32' ? 'test.exe' : 'test')
    const build = spawnSync(cc, ['-std=c11', '-Wall', '-Wextra', '-Werror', path.join(root, 'native/power/test_reader.c'), '-o', binary], { cwd: work, encoding: 'utf8' })
    assert.equal(build.status, 0, String(build.error || build.stderr))
    const run = spawnSync(binary, [], { cwd: work, encoding: 'utf8' })
    assert.equal(run.status, 0, String(run.error || run.stderr))
  } finally { fs.rmSync(work, { recursive: true, force: true }) }
})

test('optional manifest identifies this ELF and its small read-only host surface', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'))
  const e = fs.readFileSync(path.join(dir, filename))
  assert.equal(m.file, filename); assert.equal(m.module, 'pensdk_power'); assert.equal(m.platform, 'x7p')
  assert.equal(m.entrypoint, 'custom_init_jsapis'); assert.deepEqual(m.exports, ['default', 'readPercent'])
  assert.equal(m.size, e.length); assert.equal(m.sha256, createHash('sha256').update(e).digest('hex'))
  assert.equal(m.abi, 'aarch64-linux-gnu'); assert.equal(m.deviceVerified, false)
  assert.deepEqual([...e.subarray(0, 8)], [127,69,76,70,2,1,1,0]); assert.equal(e.readUInt16LE(16), 3); assert.equal(e.readUInt16LE(18), 183)
  assert.ok(e.includes(Buffer.from('/sys/class/power_supply/battery/capacity\0')))
  assert.match(fs.readFileSync(path.join(root, 'NOTICE.txt'), 'utf8'), /Fabrice Bellard/)
  const u64 = p => Number(e.readBigUInt64LE(p))
  const sections = Array.from({length:e.readUInt16LE(60)}, (_, i) => {
    const p = u64(40) + i * e.readUInt16LE(58)
    return { type:e.readUInt32LE(p+4), off:u64(p+24), size:u64(p+32), link:e.readUInt32LE(p+40), step:u64(p+56) }
  })
  const syms = sections.find(s => s.type === 11), strings = sections[syms.link].off
  const imports = [], exports = []
  for (let p = syms.off + syms.step; p < syms.off + syms.size; p += syms.step) {
    const start = strings + e.readUInt32LE(p)
    ;(e.readUInt16LE(p+6) === 0 ? imports : exports).push(e.toString('utf8', start, e.indexOf(0, start)))
  }
  assert.deepEqual(exports, ['custom_init_jsapis'])
  const allowed = new Set(['open', 'open64', 'read', 'close', 'strcmp', 'registerCModuleLoader', 'JS_NewCModule', 'JS_AddModuleExport', 'JS_SetModuleExport', 'JS_NewObject', 'JS_NewCFunction2', 'JS_DefinePropertyValueStr', '__JS_FreeValue', 'JS_NewError', 'JS_NewString', 'JS_Throw'])
  for (const symbol of imports) assert.ok(allowed.has(symbol), `unexpected import ${symbol}`)
  for (const symbol of ['read', 'close', 'registerCModuleLoader']) assert.ok(imports.includes(symbol), symbol)
  assert.ok(imports.includes('open') || imports.includes('open64'))
  const dyn = sections.find(s => s.type === 6)
  for (let p = dyn.off; p < dyn.off + dyn.size; p += dyn.step) assert.ok(![1,12,15,22,25,29].includes(u64(p)), 'unexpected runtime dependency, search path or initializer')
})
