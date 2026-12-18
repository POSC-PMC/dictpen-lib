<template>
  <div class="screen">
    <div class="summary">
      <text class="title">SDK CONTRACT TEST</text>
      <text class="status">{{ status }}</text>
      <text class="details">{{ details }}</text>
    </div>
    <div class="actions">
      <text class="scope">Stock Falcon + JS contracts</text>
      <text class="scope">OpenFalcon native: untested</text>
      <div class="exit" @click="exit"><text class="exit-label">Exit test</text></div>
    </div>
  </div>
</template>
<script>
import storage from 'storage'
import miniapp from 'miniapp'
import identity from '../../identity.js'
import { requestExit } from '../../exit.js'
import { runProbe } from '../../probe.js'
import * as core from 'dictpen-lib/core'
import * as openfalcon from 'dictpen-lib/openfalcon'
import { createData } from 'dictpen-lib/storage'
import { createBenchmark, summarizeFrameSamples } from 'dictpen-lib/benchmark'
import { sniffAudioHeader } from 'dictpen-lib/media'

export default {
  data() { return {status: 'RUNNING', details: 'Isolated test data only', closed: false} },
  async mounted() {
    try {
      await storage.setStorage('posc_x7p_context', JSON.stringify({identityType: typeof miniapp.appid,
        identityText: String(miniapp.appid), bundleVersion: identity.version, bundleAppId: identity.appid}))
      const report = await runProbe({falcon: $falcon, storage}, Object.assign({}, core, openfalcon, {createData, createBenchmark, summarizeFrameSamples, sniffAudioHeader}))
      if (this.closed) return
      this.status = report.ok ? 'PASS ' + report.checks.length + '/' + report.checks.length : 'FAIL'
      this.details = 'Entry ' + report.run + ' | ' + report.device.width + ' x ' + report.device.height
      console.log('[posc-sdk-test] ' + JSON.stringify(report))
    } catch (error) {
      if (!this.closed) { this.status = 'ERROR'; this.details = error && error.code ? error.code : 'Probe failed' }
      console.log('[posc-sdk-test-error] ' + String(error))
    }
  },
  beforeDestroy() { this.closed = true },
  methods: { exit() { requestExit($falcon, identity) } }
}
</script>
<style>
.screen { width: 100vw; height: 100vh; flex-direction: row; justify-content: space-around; align-items: center; background-color: #14212b; }
.summary { width: 54vw; }
.title { color: #bfd9e8; font-size: 6vh; }
.status { color: #9af0b5; font-size: 12vh; margin-top: 4vh; }
.details { color: #ffffff; font-size: 6vh; margin-top: 4vh; }
.actions { width: 36vw; align-items: center; }
.scope { color: #dce6eb; font-size: 5vh; margin-top: 3vh; }
.exit { width: 32vw; height: 23vh; margin-top: 7vh; border-radius: 4vh; background-color: #31516a; align-items: center; justify-content: center; }
.exit-label { color: #ffffff; font-size: 7vh; }
</style>
