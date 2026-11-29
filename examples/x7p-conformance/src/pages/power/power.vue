<template>
  <div class="page"><text class="title">SDK · 电量只读验证</text><text class="result">{{ result }}</text><text class="result">{{ run }}</text></div>
</template>
<script>
import nativePower from 'pensdk_power'
import {createPower} from '@dictpen/sdk/power.js'
export default {
  name:'power',data(){return {result:'等待电量',run:''}},
  mounted() {
    this.run=Date.now().toString(36)
    try {const percent=createPower(nativePower).readPercent();this.result='Battery '+percent+'%';console.log('[pensdk-power] '+JSON.stringify({run:this.run,percent}))}
    catch(e){this.result='FAIL '+(e.code||'EIO')}
  }
}
</script>
<style scoped>
.page { flex: 1; padding: 14px; background-color: #ffffff; } .title { font-size: 25px; color: #18365b; } .result { font-size: 24px; color: #18365b; margin-top: 8px; }
</style>
