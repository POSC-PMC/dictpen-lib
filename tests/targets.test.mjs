import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {ROOT} from '../lib/features.js'
import {loadTarget, targetIds} from '../lib/targets.js'

const ids = ['a6p','a7','a7p','p5','s6p','s7pro','space','x5','x5pro','x6pro','x7','x7p','x8p']
test('all explicit retail targets have a descriptor and an adapter', () => {
  assert.deepEqual(targetIds(), ids)
  for (const id of ids) {
    const t = loadTarget(id)
    assert.equal(t.schemaVersion, 1); assert.equal(t.id, id)
    assert.ok(t.label && t.level && Array.isArray(t.sources))
    const adapter = readFileSync(join(ROOT,'targets',id,'adapter.mjs'),'utf8')
    assert.match(adapter, /inspectTarget/); assert.match(adapter, /bindTarget/)
  }
})
test('X7P is the only target with pinned native libraries', () => {
  assert.equal(loadTarget('x7p').libraries.length, 2)
  for (const id of ids.filter(id => id !== 'x7p')) assert.deepEqual(loadTarget(id).libraries || [], [])
})
