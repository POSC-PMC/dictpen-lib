<template>
  <div class="page"><text class="title">SDK · 空白 / 内存对照</text><text class="line">{{ first }}</text><text class="line">{{ second }}</text><text class="line">{{ run }}</text></div>
</template>
<script>
import {performancePage} from '../../performance.js'
export default performancePage('perf',['blank','memory'])
</script>
<style scoped>
.page { flex: 1; padding: 14px; background-color: #ffffff; } .title { font-size: 25px; color: #18365b; } .line { font-size: 21px; color: #18365b; margin-top: 7px; }
</style>
