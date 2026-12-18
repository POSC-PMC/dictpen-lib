import test from 'node:test'
import assert from 'node:assert/strict'
import * as core from '../dist/features/core/index.js'
import * as openfalcon from '../dist/features/openfalcon/index.js'
import {createData} from '../dist/features/storage/index.js'
import {createBenchmark, summarizeFrameSamples} from '../dist/features/benchmark/index.js'
import {sniffAudioHeader} from '../dist/features/media/index.js'

const {runProbe} = await import('../examples/openfalcon-device-test/src/probe.js').catch(() => ({}))
const api = {...core, ...openfalcon, createData, createBenchmark, summarizeFrameSamples, sniffAudioHeader}
const {requestExit} = await import('../examples/openfalcon-device-test/src/exit.js').catch(() => ({}))

test('test exit uses the current context identity and refuses a missing identity', () => {
  assert.equal(typeof requestExit, 'function', 'context-scoped exit helper exists')
  const closed = [], falcon = {closeApp(id) { closed.push(id) }}
  requestExit(falcon, {appid: '8000000000000987'})
  assert.deepEqual(closed, ['8000000000000987'])
  assert.throws(() => requestExit(falcon, {}))
  assert.throws(() => requestExit(falcon, {appid: '../other'}))
  assert.deepEqual(closed, ['8000000000000987'])
})
function fixture() {
  const values = new Map()
  return {falcon: {env: {deviceWidth: 936, deviceHeight: 280, deviceModel: 'fixture', version: 'fixture'}},
    storage: {values, async getStorageKeys() { return [...values.keys()] },
      async getStorage(key) { return values.get(key) ?? null }, async setStorage(key, value) { values.set(key, value); return 0 }}}
}

test('device probe separates JS contracts from stock storage and verifies next-entry data', async () => {
  assert.equal(typeof runProbe, 'function', 'reusable device probe exists')
  const host = fixture(), first = await runProbe(host, api), second = await runProbe(host, api)
  assert.equal(first.ok, true, JSON.stringify(first.checks))
  assert.equal(first.run, 1)
  assert.equal(second.ok, true, JSON.stringify(second.checks))
  assert.equal(second.run, 2)
  assert.equal(second.openfalconNative, 'untested')
  assert.equal(second.timing.source, 'timer')
  assert.equal(second.timing.presentationHz, null)
  assert.equal(second.timing.readbackFps, null)
  assert.ok(second.timing.callbackHz > 0)
  assert.deepEqual(second.audioHeaders, {offsetView: 'flac', truncated: 'unknown', aac: 'unknown', encrypted: 'ncm'})
  assert.ok(second.checks.some(check => check.kind === 'js-contract'))
  assert.ok(second.checks.some(check => check.kind === 'stock-storage'))
  assert.equal(host.storage.values.get('posc_x7p_runs'), '2')
})

test('device probe refuses a corrupt run marker without overwriting it', async () => {
  assert.equal(typeof runProbe, 'function', 'reusable device probe exists')
  const host = fixture(); host.storage.values.set('posc_x7p_runs', 'broken')
  await assert.rejects(runProbe(host, api), {code: 'EINTEGRITY'})
  assert.equal(host.storage.values.get('posc_x7p_runs'), 'broken')
})

test('device probe requires the declared stock storage contract', async () => {
  assert.equal(typeof runProbe, 'function', 'reusable device probe exists')
  await assert.rejects(runProbe({falcon: {env: {}}, storage: {}}, api), {code: 'ENOTSUP'})
})
