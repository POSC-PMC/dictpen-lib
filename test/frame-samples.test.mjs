import test from 'node:test'
import assert from 'node:assert/strict'
import * as benchmark from '../dist/features/benchmark/index.js'

const summarize = value => {
  assert.equal(typeof benchmark.summarizeFrameSamples, 'function', 'public frame sample summary exists')
  return benchmark.summarizeFrameSamples(value)
}

test('frame summary preserves target/readback and measures only supplied callback intervals', () => {
  const intervalsMs = Object.freeze([40, 10, 20, 30])
  const report = summarize({source: 'animation-callback', intervalsMs, targetFps: 60, readbackFps: 30})
  assert.equal(report.targetFps, 60)
  assert.equal(report.readbackFps, 30)
  assert.equal(report.callbackHz, 40)
  assert.equal(report.presentationHz, null)
  assert.equal(report.meanMs, 25)
  assert.deepEqual([report.p50Ms, report.p95Ms, report.p99Ms, report.maxMs], [20, 40, 40, 40])
  assert.equal(report.overBudgetCount, 3)
  assert.equal(report.sampleCount, 4)
  assert.deepEqual(report.rawMs, [40, 10, 20, 30])
  report.rawMs.pop()
  assert.deepEqual(intervalsMs, [40, 10, 20, 30])
})

test('presentation samples never inherit rate from requested or configured FPS', () => {
  const report = summarize({source: 'presentation', intervalsMs: [20, 20], targetFps: 60, readbackFps: 60})
  assert.equal(report.presentationHz, 50)
  assert.equal(report.callbackHz, null)
  assert.equal(report.source, 'presentation')
})

test('timer samples remain timer observations and an empty trace stays unknown', () => {
  const report = summarize({source: 'timer', intervalsMs: [25, 25]})
  assert.equal(report.callbackHz, 40)
  assert.equal(report.presentationHz, null)
  assert.equal(report.targetFps, null)
  assert.equal(report.readbackFps, null)
  assert.equal(report.overBudgetCount, null)
  const empty = summarize({source: 'timer', intervalsMs: []})
  for (const key of ['callbackHz', 'presentationHz', 'meanMs', 'p50Ms', 'p95Ms', 'p99Ms', 'maxMs']) assert.equal(empty[key], null)
  assert.equal(empty.sampleCount, 0)
})

test('frame summary refuses unbounded, invalid or unlabeled evidence without coercion', () => {
  for (const input of [null, {}, {source: 'fps', intervalsMs: [1]}, {source: 'timer', intervalsMs: [0]},
    {source: 'timer', intervalsMs: [-1]}, {source: 'timer', intervalsMs: [Infinity]},
    {source: 'timer', intervalsMs: ['16']}, {source: 'timer', intervalsMs: new Array(2)},
    {source: 'timer', intervalsMs: [Number.MIN_VALUE]}, {source: 'timer', intervalsMs: [600001]},
    {source: 'timer', intervalsMs: Array(513).fill(16)}, {source: 'timer', intervalsMs: [16], targetFps: 0},
    {source: 'timer', intervalsMs: [16], readbackFps: '60'}]) {
    assert.throws(() => summarize(input), {code: 'EINVAL'})
  }
})
