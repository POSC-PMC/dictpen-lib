import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedChallenge } from '../src/challenge.mjs'

test('核对用的期望值使用无符号 32 位结果', () => {
  assert.equal(expectedChallenge(0), 0x5a17c3e1)
  assert.equal(expectedChallenge(0xffffffff), 0xa5e83c1e)
  assert.equal(expectedChallenge(0x5a17c3e1), 0)
})
