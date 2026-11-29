import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {ROOT, FEATURES, featureEntry, featureSpecifier} from '../lib/features.js'
import {loadTarget, targetIds} from '../lib/targets.js'
import {render} from '../lib/generate.js'
import {createCamera} from '../camera/universal/index.js'
import {createPenSDK} from '../core/universal/index.js'

test('feature directories resolve target override first, then universal', () => {
  assert.equal(FEATURES.length, 7)
  assert.match(featureEntry('power','x7p'), /power[\\/]x7p[\\/]index\.js$/)
  assert.match(featureEntry('http','x7p'), /http[\\/]universal[\\/]index\.js$/)
  assert.match(featureSpecifier('power','x7p'), /^dictpen-lib\/power\/x7p\/index\.js$/)
  assert.throws(() => featureEntry('camera','../x7p'), {code:'EINVAL'})
})
test('generated file statically selects only requested features and target overrides', () => {
  const text = render({version:1,target:'x7p',features:['core','power','http']})
  assert.match(text, /export \* as core from 'dictpen-lib\/core\/x7p\/index\.js'/)
  assert.match(text, /export \* as power from 'dictpen-lib\/power\/x7p\/index\.js'/)
  assert.match(text, /export \* as http from 'dictpen-lib\/http\/universal\/index\.js'/)
  assert.doesNotMatch(text, /camera/)
})
test('target registry and X7P pinned libraries are internally consistent', () => {
  assert.deepEqual(targetIds(), ['a6p','a7','a7p','p5','s6p','s7pro','space','x5','x5pro','x6pro','x7','x7p','x8p'])
  const x = loadTarget('x7p')
  assert.equal(x.id, 'x7p'); assert.equal(x.libraries.length, 2)
  for (const lib of x.libraries) {
    const file = join(ROOT, lib.from), data = readFileSync(file)
    assert.equal(createHash('sha256').update(data).digest('hex'), lib.sha256)
    assert.ok(existsSync(join(ROOT, lib.notice)))
    assert.ok(lib.to.startsWith('libs/'))
  }
  for (const id of targetIds().filter(id => id !== 'x7p')) assert.deepEqual(loadTarget(id).libraries || [], [])
})
test('camera is a feature facade and does not invent a backend', async () => {
  const camera = createCamera()
  assert.equal(camera.supports('camera.capture'), false)
  await assert.rejects(camera.capture({userGesture:true}), e => e.code === 'ENOTSUP')
  const sdk = createPenSDK(); sdk.kv.stage('x','memory')
  assert.equal(sdk.kv.peek('x'), 'memory')
})
