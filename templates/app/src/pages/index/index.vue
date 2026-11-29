<template>
  <div class="page">
    <text class="heading">词典笔 · SDK 原生自检</text>
    <text class="result">{{ result }}</text>
    <text class="detail">{{ detail }}</text>
    <text class="detail">{{ device }}</text>
    <text class="button" @click="runChallenge">重新验证</text>
  </div>
</template>
<script>
import { createPenSDK } from '@dictpen/sdk'
import nativeModule from 'pensdk_native'
import { expectedChallenge } from '../../challenge.mjs'

export default {
  name: 'index',
  data() { return { result: '等待运行', detail: '', device: '', seq: 0 } },
  mounted() { this.runChallenge() },
  methods: {
    runChallenge() {
      // 每次产生新的输入，实际返回值只能来自随包原生库，不做 JS 回退。
      const now = Date.now(), value = now >>> 0, expected = expectedChallenge(value)
      const runId = now.toString(36) + '-' + (++this.seq)
      const report = { runId, value, expected, actual: null, pass: false }
      try {
        const sdk = createPenSDK({ falcon: $falcon, native: nativeModule })
        report.actual = sdk.native.challenge(value)
        report.pass = report.actual === expected
        const info = sdk.device.info()
        this.device = (info.model || '未知机型') + ' · Falcon ' + (info.falcon || '?') + ' · API ' + (info.api || '?') + ' · ' + (info.width || '?') + '×' + (info.height || '?')
      } catch (error) {
        report.code = String(error.code || 'EIO')
      }
      this.result = (report.pass ? 'SDK PASS' : 'SDK FAIL') + ' · ' + runId
      this.detail = '输入 ' + value + '　期望 ' + expected + '　返回 ' + (report.actual === null ? (report.code || '无') : report.actual)
      console.log('[pensdk-conformance] ' + JSON.stringify(report))
    }
  }
}
</script>
<style scoped>
.page { flex: 1; padding: 14px; background-color: #f5f8fc; }
.heading { font-size: 25px; color: #18365b; }
.result { font-size: 24px; color: #1c5e59; margin-top: 6px; }
.detail { font-size: 16px; color: #24374a; margin-top: 4px; }
.button { font-size: 20px; color: #ffffff; background-color: #214e76; padding: 6px; margin-top: 6px; }
</style>
