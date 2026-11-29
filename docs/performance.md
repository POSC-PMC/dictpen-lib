# Falcon 离线采样：空白、内存更新、显式提交

这个探针测的是**同一页面的 JS 定时回调隔了多久才得到执行**，不是屏幕帧率、触摸到显示的端到端延迟、磁盘写入耗时或整机 I/O。三组用相同的异步定时器。导入模块、创建采样器都不会启动测量或提交；只有页面显式调用 `start` 或 `startCommit` 才开始。无需网络或原生库。

## 接到验收页

独立测试包使用单独的 appid：`perf` 页只做空白与内存各 24 个样本；`singleCommit` 页仅由另行授权的显式操作启动，最多写 1 次。下面将事件处理方法列在一起便于拷贝，集成时把提交入口保留在单独的页面上。**只在确认可覆盖本测试包的 `pensdk.benchmark` 键后提交**。单次提交只用于核对调用链及本次间隔，不能据此与 24 个样本作尾延迟比较。

```vue
<template>
  <div>
    <text @click="blank">测空白</text>
    <text @click="memory">测内存更新（不写入）</text>
    <text @click="confirmCommit">确认提交测试数据（最多写 1 次）</text>
    <text @click="stop">取消本轮</text>
    <text>{{ summary }}</text>
  </div>
</template>
<script>
import { createBenchmark } from '@dictpen/sdk/benchmark.js'

const opts = {samples: 24, intervalMs: 20, timeoutMs: 3000}
const oneCommit = {samples: 1, intervalMs: 20, timeoutMs: 3000}
export default {
  data() { return {summary: '等待选择场景'} },
  onHide() { this.leave() },
  onUnload() { this.leave() },
  methods: {
    blank() { this.measure('blank') },
    memory() { this.measure('memory') },
    confirmCommit() { this.measure('commit') }, // 只由这个明确的用户操作调用
    stop() { if (this._run) this._run.cancel() },
    leave() {
      this.stop()
      this._run = null // 不让迟到的 done 更新已隐藏/卸载的页面
    },
    async measure(mode) {
      if (this._run) return
      try {
        if (!this._bench) {
          const api = $falcon.jsapi || {}
          this._bench = createBenchmark({storage: api.storage})
        }
        const run = mode === 'commit'
          ? this._bench.startCommit(kv => kv.flush(), oneCommit)
          : this._bench.start(mode, opts)
        this._run = run
        const r = await run.done
        if (this._run !== run) return
        this._run = null
        this._lastReport = r // 仅保留最近一轮原始值；需要导出时另设结束后的按钮
        this.summary = r.mode + ' ' + r.status + (r.code ? ' ' + r.code : '') +
          ' n=' + r.sampleCount + ' p95/max(ms)=' + r.p95Ms + '/' + r.maxMs +
          ' 读/写=' + r.storageCalls.reads + '/' + r.storageCalls.writes
      } catch (e) { this.summary = '未启动：' + (e.code || 'EIO') }
    }
  }
}
</script>
```

`storage` 要符合 SDK 的宿主接口：`getStorage({key})` / `setStorage({key,data})`，同步完成或返回代表实际完成的 Promise。如果固件只提供回调式写入，先用该固件的成功/失败回调包装成 Promise；不要把“请求已排队”当作“写入成功”。不传 `storage` 也可以运行空白和内存组。只注入测试包自己的存储，不传业务 `sdk.kv`，不要在回调中使用闭包里的业务实例。

## 测了什么

| 单次运行 | 每个间隔开始时的工作 | 应看到的 SDK 存储调用 |
| --- | --- | --- |
| `start('blank', opts)` | 除采样本身外不做更新 | 读 0、写 0 |
| `start('memory', opts)` | 真实 `sdk.kv.stage` 用窗口序号字符串覆盖同一个键，工作队列仅在内存中 | 读 0、写 0 |
| `startCommit(callback, opts)` | 同样暂存，再把只含 `flush()` 的本窗口句柄传给显式提供的回调；不提供默认提交 | 传 `kv => kv.flush()` 时每个空闲窗口最多一次 `setStorage`；空回调不会写入 |

探针先异步启动，再按 `intervalMs` 预约下一次唤醒，随后才执行该窗口的工作。某次执行长时间占住 JS 线程，会使本次间隔变长；若提交只是异步等待，定时器继续采样，不能把整个 Promise 等待时间误作卡顿。前一笔未结束就跳过新工作（`skippedBusy`），不累积提交、不补跑错过的 tick。最后一个间隔后等待已有提交结束，仍受同一个总超时限制。

每次运行使用新建的隔离 SDK 和同一个测试键；`flush()` 不会顺便提交业务数据，同一窗口重复调用也不重复写。库不读回测试值，不把报告、日志或截图写入任何存储。**显式提交的测试值可能留在包内，不会自动清理**。回调本身也应仅返回或 `await` 该句柄的 `flush()`，不做日志、截图、网络、渲染或其它 I/O。

## 参数、结果与边界

- `samples` 是目标间隔数（整数 1–512；空白与内存默认 40，显式提交默认 1）；`intervalMs` 是预约间隔（1–60000 ms，默认 16）；`timeoutMs` 是整轮预算，含启动和最后的提交（1–600000 ms，默认 10000）。超出范围报 `EINVAL`，不截断或静默丢样。
- `{done, cancel}`：启动参数无效或实例忙会同步抛 `SDKError`；一旦返回句柄，`done` 以报告结束。`status` 为 `completed`、`cancelled`、`timed-out` 或 `failed`，`code` 分别为 `null`、`ECANCELLED`、`ETIMEDOUT` 或具体错误码（如后端缺失 `ENOTSUP`、宿主错误 `EIO`）。`cancel()` 可重复调用。
- `rawMs[i]` 按时间顺序保留完整的实际间隔 `t[i+1] - t[i]`（ms）；零延迟启动任务不计入样本。例如预约 16 ms 而 24 ms 才唤醒，原始值为 24，额外迟到量为 8。`sampleCount === rawMs.length`；`maxMs/p50Ms/p95Ms/p99Ms` 基于这些原始值。分位数用最近秩：升序第 `ceil(p × n / 100)` 个，不插值；无样本时四项都是 `null`。
- 结果带 `mode/requestedSamples/intervalMs/timeoutMs`。`storageCalls.reads/writes` 是本轮 SDK **实际调用宿主方法的尝试次数**，包括宿主报错的调用；方法不存在没有调用，不计。它不是物理闪存写入次数，也不含系统加载字节码或其它代码绕过探针的 I/O。`stagedUpdates` 为成功暂存次数，`peakStagedKeys` 为本轮单键队列峰值（0 或 1），`commitCalls` 为回调启动数，不等于调用宿主的次数。
- 最多 512 个原始数字；停止后才生成至多同样长度的排序副本，不改变原始顺序。每实例最多一轮、两个定时器（探针与超时）和一个在途提交，不维护历史。页面若需比较，可在内存中每种模式保留最近一份报告，不要无限追加。
- 取消/超时停止新工作、撤销未使用的 `flush` 句柄，返回已完成的间隔，不填充超时后才唤醒的样本。**不能撤销已交给宿主的写入，也不能抢占正在运行的同步 JS**；同一个实例在旧回调和写入结算前仍报 `EBUSY`。不要用另建实例绕开。不要将部分报告或小样本的 p99 当作可靠的尾延迟结论。
- QuickJS 运行时默认使用 `Date.now()` 和宿主的一次性 `setTimeout/clearTimeout`，不使用 Node、`window`、`performance` 或 `AbortController`。也可传 `createBenchmark({storage, clock: {now, setTimeout, clearTimeout}})`：`now()` 返回有限且不倒退的毫秒数；定时器异步调用一次，返回可取消句柄。优先传单调时钟；检测到回拨或非有限值时报告 `failed/EIO`。

## 如何验收

本机从工程根目录运行 `node --test tests/benchmark.test.mjs`。测试使用可推进的虚拟时钟和内存宿主，断言每个原始间隔和分位数、零 I/O 热路径、提交调用计数、超时/取消与迟到的回调；不依赖本机调度精度，不连接设备。

另行进行页面验收时，用相同页面、参数和空闲条件手动比较三组。记录 `status`、实际/目标样本数、原始间隔及分位数、存储调用数、队列峰值与跳过数；只有参数一致且工作量可比的完整报告才适合做组间比较。页面、操作者和采集工具均须在测量期间关闭日志、截图、轮询和结果落盘；一轮结束后再显示、截图或手工导出。主机测试结果不代表任何特定固件的真机延迟或持久化保证。
