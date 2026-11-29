import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedChallenge } from '../src/challenge.mjs'
import { createPenSDK } from '@dictpen/sdk'

test('宿主上可以导入同一 SDK，没有设备后端时不冒充原生成功', () => {
  const sdk = createPenSDK()
  assert.equal(sdk.supports('native.challenge'), false)
  assert.throws(() => sdk.native.challenge(0), e => e.code === 'ENOTSUP')
})

test('核对用的期望值使用无符号 32 位结果', () => {
  assert.equal(expectedChallenge(0), 0x5a17c3e1)
  assert.equal(expectedChallenge(0xffffffff), 0xa5e83c1e)
  assert.equal(expectedChallenge(0x5a17c3e1), 0)
})
