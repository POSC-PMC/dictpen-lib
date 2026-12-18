# PenScheduler 来源与性能证据整合

用户补充的融合来源为 [VFearIE/PenScheduler](https://github.com/VFearIE/PenScheduler/tree/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc)，核对时间 2026-12-18，修订 `38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc`。该修订标记 1.0.9；文档使用的 2026-12-19 是上游发行标记，不是本次设备实测日期。

SDK 将其作为 POSC-PMC 六仓库之外的补充来源，保持通用库和系统零侵染边界。可复用的性能经验落实为 `dictpen-lib/benchmark` 的 `summarizeFrameSamples`：目标预算、引擎设置读回、定时/动画回调和实际呈现是不同证据，不能用其中一个填补另一个未知值。此 helper 独立实现基本统计，没有复制上游 GPL 实现或二进制。

## 对照审查

| 上游能力与事实 | 当前 SDK 的处理 |
|---|---|
| 目标 60/48/45/30/20/10 档；点选合并、迟到回执处理 | 应用层策略保留在上游；SDK 记录调用者提供的 targetFps 预算，不执行全局调帧 |
| 原厂热调入口、特定固件的 fpsctl 原生模块 | 登记为宿主专属功能；SDK 没有静态导入、进程内存写入或按营销型号选择二进制 |
| 配置/原生读回不等于上屏 FPS；负载比也是间接指标 | 新 helper 分离 readbackFps、callbackHz、presentationHz，没有自动推导物理刷新率 |
| Weston 样本只计有 damage 的完成呈现 | 已有可信采样器可提交 `source: 'presentation'` 的间隔；helper 本身不启动 shell、采样器或捕获系统日志 |
| 保持助手、配置挂载、GPU/温控调度 | 属于完整系统工具的部署/策略范围，作为上游边界保留；SDK 不安装服务或改写配置 |
| 上传诊断与客户端内置签名参数 | SDK 继续使用现有显式网络/上传授权，不引入上游端点、内置协议参数或全量设备日志 |

原始证据：[README](https://github.com/VFearIE/PenScheduler/blob/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc/README.md)、[view/core.js](https://github.com/VFearIE/PenScheduler/blob/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc/view/core.js)、[native/fpsctl.c](https://github.com/VFearIE/PenScheduler/blob/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc/native/fpsctl.c)、[诊断与采样](https://github.com/VFearIE/PenScheduler/blob/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc/src/lib/report.js)。上游声称的机型支持和历史验收不是本次 SDK 对这些设备的复测。

## API

```ts
import { createBenchmark, summarizeFrameSamples } from 'dictpen-lib/benchmark'

const probe = createBenchmark().start('blank', {
  samples: 40, intervalMs: 16, timeoutMs: 5000
})
const result = await probe.done
if (result.status === 'completed') {
  const evidence = summarizeFrameSamples({
    source: 'timer',
    intervalsMs: result.rawMs,
    targetFps: 60,       // 分析预算，不会对宿主发出调帧请求
    readbackFps: null    // 没有独立读回时保持未知
  })
  // evidence.callbackHz 是 timer 回调的平均频率。
  // evidence.presentationHz === null，不能把 callbackHz 标成上屏 FPS。
}
```

必须显式提供 source：

- `timer`：应用定时回调间隔，只输出 callbackHz。
- `animation-callback`：同一动画回调时钟的间隔，只输出 callbackHz；回调发生不证明画面已呈现。
- `presentation`：调用者确认的实际完成呈现间隔，只输出 presentationHz。需要在业务记录中说明采样器、输出、窗口、damage 过滤等证据。

helper 只处理输入，不认证来源真实性，也不替调用者从系统采样。间隔必须来自同一个时钟与观测窗口。最多 512 个有限正数样本，每个间隔最多 600000ms；拒绝字符串、空洞、无穷值和无来源数据。可选目标/读回为有限正数，最多 1000；null/未提供均为未知。

结果包含原始顺序的新数组 rawMs、sampleCount、meanMs、最近秩 p50/p95/p99/max、budgetMs 及 overBudgetCount。平均频率计算为 `1000 / meanMs`；不是逐个频率的算术平均。空样本返回 null 统计，不把目标值冒充观测。没有预算时 overBudgetCount 为 null；超预算计数不是丢帧计数，也不是用户可感知卡顿的完整度量。

## 许可与验证边界

PenScheduler 原创源码为 GPL-3.0-or-later，继承代码保留原作者声明。其 [NOTICE](https://github.com/VFearIE/PenScheduler/blob/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc/NOTICE.md) 明确正式 bridge 二进制尚未恢复对应源码和独立许可链；另一 fpsctl 模块来自 56dz 的 GPL 贡献，QuickJS 头另有 MIT 许可。本次仅核对公开行为与必要事实，不将这些第三方材料重新许可或捆入 SDK。

新增统计测试覆盖来源分离、目标/读回不覆盖观测、空值、分位数、输入边界与不修改原数组。独立 X7p 应用增加真实定时回调的统计验收，始终标记 timer，不修改共享 renderer 的 max_fps，不安装 PenScheduler，不声称已测其全局调帧、保持助手或其他机型。完整设备证据见 [X7p 实测记录](x7p-posc-validation.md)。
