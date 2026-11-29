import { createBenchmark } from '@dictpen/sdk/benchmark.js'
import { createPenSDK } from '@dictpen/sdk'

// The commit page is not linked from normal startup; the operator opens it explicitly.
let commitUsed = false
export function performancePage(name, modes) {
  return {
    name,
    data() { return {title:name, first:'等待采样', second:'', run:'', active:null} },
    async mounted() {
      this.run=Date.now().toString(36)
      const jsapi=$falcon.jsapi || {}, bench=createBenchmark({storage:jsapi.storage})
      const reports=[]
      try {
        for (const mode of modes) {
          if (mode==='commit' && commitUsed) {this.first='本进程已调用一次；不会重写'; return}
          if (mode==='commit') commitUsed=true
          const options={samples:mode==='commit' ? 1 : 24, intervalMs:16, timeoutMs:6000}
          const work=mode==='commit' ? bench.startCommit(kv=>kv.flush(),options) : bench.start(mode,options)
          this.active=work.cancel
          const r=await work.done
          this.active=null
          reports.push(r)
          if (r.status!=='completed') break
        }
        const describe=r=>r.mode+' '+r.status+' '+(r.code||'')+' n='+r.sampleCount+' p50/p95/max='+r.p50Ms+'/'+r.p95Ms+'/'+r.maxMs+'ms R/W='+r.storageCalls.reads+'/'+r.storageCalls.writes
        this.first=describe(reports[0]);this.second=reports[1] ? describe(reports[1]) : ''
        let readBack=null
        if (modes[0]==='commit' && reports[0].status==='completed') {
          readBack=(await createPenSDK({falcon:$falcon}).kv.read('pensdk.benchmark'))==='0'
          this.first+=' readback='+String(readBack)
        }
        console.log('[pensdk-performance] '+JSON.stringify({run:this.run,reports,readBack}))
      } catch (e) { this.first='FAIL '+(e.code||'EIO') }
    },
    onHide() { if(this.active) this.active() },
    onUnload() { if(this.active) this.active() },
    beforeUnmount() { if(this.active) this.active() }
  }
}
