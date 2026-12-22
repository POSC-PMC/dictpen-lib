import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const source = readFileSync(new URL('../features/network/native/module.cpp', import.meta.url), 'utf8')

test('native results use own properties, never inherited setters', () => {
  assert.doesNotMatch(source.match(/JS_SetProperty\w+/)?.[0] ?? '', /JS_SetProperty/)
  assert.ok(source.includes('JS_DefinePropertyValueUint32') && source.includes('JS_DefinePropertyValueStr'))
})

test('JS close and finalizer hand active operations to the same reclaimer', () => {
  for (const name of ['destroy', 'closeHandle']) {
    const body = source.split(` ${name}(`)[1].split('\n}')[0]
    assert.doesNotMatch(body, /delete |\.join\(/)
    assert.match(body, /retire\(/)
  }
})
