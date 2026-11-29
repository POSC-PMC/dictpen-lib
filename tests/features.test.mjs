import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Only the checked-in matrix is required. Never open the source workbook, a device or a URL.
const local = path => new URL(path, import.meta.url)
const spec = () => JSON.parse(readFileSync(local('../spec/features.json'), 'utf8'))
const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => `A${a + i}`)
const rows = m => [...m.principles, ...m.features, ...m.pm]
const text = (s, where) => assert.ok(typeof s === 'string' && s.trim(), where)

test('中文索引保留工作表行号、原文与单独的 PM 表项', () => {
  const lines = readFileSync(local('../docs/features.md'), 'utf8').split(/\r?\n/)
  const sourceRows = lines.filter(l => /^\| [AC]\d+ \|/.test(l))
  const all = rows(spec())
  assert.equal(sourceRows.length, all.length)
  for (const [i, r] of all.entries()) {
    assert.ok(sourceRows[i].startsWith(`| ${r.cell} | ${r.text} | ${r.note || '—'} |`), r.cell)
    assert.ok(sourceRows[i].endsWith(`：${r.detail} |`), `${r.cell}.detail`)
    for (const api of r.api) assert.ok(sourceRows[i].includes('`' + api + '`'), `${r.cell}: ${api}`)
  }
})

test('矩阵引用的 API 都是运行时可寻址的真实方法；探测不被当作设备验收', async () => {
  const [{createPenSDK}, {createMedia}, {createData}, {createNetwork}, {createPower}, errors] = await Promise.all([
    import('../packages/sdk/index.js'), import('../packages/sdk/media.js'), import('../packages/sdk/data.js'),
    import('../packages/sdk/network.js'), import('../packages/sdk/power.js'), import('../packages/sdk/errors.js')
  ])
  const sdk = createPenSDK(), page = sdk.page.scope()
  const viewport = sdk.layout.viewport({width: 1, height: 1, designWidth: 1, designHeight: 1})
  const env = {sdk, page, viewport, errors, power: createPower(), media: createMedia(), data: createData(), network: createNetwork()}
  try {
    for (const r of rows(spec())) for (const path of r.api) {
      const resolved = path.split('.').reduce((o, key) => o && Object.hasOwn(o, key) ? o[key] : undefined, env)
      assert.equal(typeof resolved, 'function', `${r.cell}: ${path}`)
    }
    assert.equal(env.media.supports('camera.capture'), false)
    assert.equal(env.data.supports('readFile'), false)
  } finally { page.dispose(); await env.media.dispose(); env.network.close() }
})

test('工作表1：原则、54 个 SDK 行（含重复）和两项 PM 分开且顺序不变', () => {
  const m = spec()
  assert.equal(m.sheet, '工作表1')
  assert.deepEqual(m.principles.map(r => r.cell), ['A1', 'A2'])
  assert.deepEqual(m.features.map(r => r.cell), [...range(4, 11), ...range(13, 58)])
  assert.deepEqual(m.pm.map(r => r.cell), ['C4', 'C5'])
  assert.deepEqual(m.features.filter(r => r.text === '音频播放').map(r => r.cell), ['A11', 'A37'])
})

test('原文与相邻备注（含空白、全角标点和英文大小写）与只读提取指纹相符', () => {
  const tuples = rows(spec()).map(({cell, text, noteCell, note}) => [cell, text, noteCell, note])
  assert.equal(createHash('sha256').update(JSON.stringify(tuples)).digest('hex'),
    'c960476fb73e5f401ef1b754b0396c8a31cce6595802863db55c935759fdc3f5')
})

test('逐项记录实现、依赖、权限、I/O、验收；实机结论必须另附同机证据', () => {
  const m = spec()
  for (const r of rows(m)) {
    for (const k of ['detail', 'backend', 'permission', 'disk', 'acceptance']) text(r[k], `${r.cell}.${k}`)
    assert.ok(Array.isArray(r.api) && new Set(r.api).size === r.api.length, `${r.cell}.api`)
    assert.ok(['code', 'partial', 'gap', 'policy', 'external'].includes(r.implementation), r.cell)
    if (['gap', 'external'].includes(r.implementation)) assert.deepEqual(r.api, [], r.cell)
    if (r.implementation === 'code') assert.ok(r.api.length, r.cell)
    assert.ok(['unverified', 'verified', 'not-applicable'].includes(r.x7p), r.cell)
    assert.ok(Array.isArray(r.evidence), r.cell)
    if (r.x7p === 'verified') {
      assert.equal(r.implementation, 'code', `部分实现不能作为整行验收：${r.cell}`)
      assert.ok(r.evidence.length, r.cell)
      for (const e of r.evidence) {
        assert.equal(e.model, 'X7P'); assert.equal(e.cell, r.cell)
        for (const k of ['firmware', 'runId', 'caseId', 'resultRef', 'reviewer']) text(e[k], `${r.cell}.${k}`)
        assert.match(e.amrSha256, /^[0-9a-f]{64}$/)
      }
    } else if (r.x7p === 'not-applicable') {
      assert.ok(m.pm.includes(r) || m.principles.includes(r), r.cell)
    }
  }
  for (const r of m.pm) { assert.equal(r.implementation, 'external'); assert.equal(r.x7p, 'not-applicable') }
})
