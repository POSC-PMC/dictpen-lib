# POSC-PMC 社区公开来源调查

调查日期：2026-12-20（Asia/Shanghai）；组织/成员分页快照为 07:45:18–07:45:19 UTC。本轮只使用匿名 GitHub REST 和公开修订的 raw 文本，没有读取认证账户资料、固件或二进制。本文补充 [既有 POSC 融合说明](posc-integration.md) 的分页覆盖和新版源码核对，不把仓库盘点等同于功能实现或实机验收。

## 分页范围与覆盖结论

| 入口 | 分页参数与结果 | 终止证据 |
|---|---|---|
| [组织公开仓库 page 1](https://api.github.com/orgs/POSC-PMC/repos?type=public&sort=full_name&per_page=100&page=1) | `type=public&sort=full_name&per_page=100`，HTTP 200，6 项 | 响应无 Link；额外请求 page 2 确认为空 |
| [组织公开仓库 page 2](https://api.github.com/orgs/POSC-PMC/repos?type=public&sort=full_name&per_page=100&page=2) | 同参数，HTTP 200，0 项 | Link 仅 prev/last/first，均指 page 1，没有 next |
| [组织公开成员 page 1](https://api.github.com/orgs/POSC-PMC/public_members?per_page=100&page=1) | `per_page=100`，HTTP 200，0 项 | 空数组且无 Link；已到空页终点 |

本轮完整枚举到 **6 个公开组织仓库（含 1 个 fork）、0 个公开成员、0 个可按该成员集合继续枚举的成员仓库**。0 个公开成员只描述匿名接口在该时刻的公开可见集合，不表示组织无人、不存在隐藏成员或私人仓库。没有用 contributors、提交作者、README 目录名、Star、fork 归属替代成员身份；没有递归调查其他组织的成员。因此“成员词典笔仓库清单”本轮为空，不虚构采用点。此前单独调查的 1232RvE、VFearIE/PenScheduler 等仍按各自文档归属，不宣称它们是本轮找到的 POSC-PMC 公开成员。

所有仓库均用默认分支当时的 commit SHA 固定，再读取该 SHA 的递归 Git tree；6 棵 tree 的 `truncated=false`，合计 2,803 个 blob 路径。该数字是文件清单覆盖数，**不是逐文件源码审计数**。不跟随 submodule 递归拉取。缓存仅在 Git 已忽略的 `build/community-fusion/posc/`：分页记录、固定修订与 tree 元数据、选定 README/许可/源码文本；缓存不作为发布依赖。

## 六仓库完整清单与筛选理由

| 仓库、默认分支、固定修订 | 相关性与本轮处理 | 许可核对与不采用的范围 |
|---|---|---|
| [DictionaryPen-Notes](https://github.com/POSC-PMC/DictionaryPen-Notes/tree/1e4dbeb705cd9ffc4c532c2302447e01426b2332)，`main`，`1e4dbeb705cd9ffc4c532c2302447e01426b2332` | 直接相关，47 个 blob；README 设备索引、运行时/生命周期、S7P 证据边界和 YDX7P 应用笔记用于交叉核对 | 完整 tree 未见 LICENSE/COPYING/NOTICE 文件；仅独立整理事实与链接，不复制笔记全文、附表或无许可实现；与旧记录相同修订 |
| [dictpen-lib](https://github.com/POSC-PMC/dictpen-lib/tree/30c4836e1afd9cea7aa6f7b1488d0a4a6a95f520)，`main`，`30c4836e1afd9cea7aa6f7b1488d0a4a6a95f520` | 直接相关，144 个 blob；核对 README、OpenFalcon adapter、媒体与 HTTP、测量视口，避免把上游已有内容重复列为新融合 | 根 LICENSE 为 LGPLv3；当前工作区 package 元数据为 ISC，仍有既存许可差异。不能把远端同名仓库代码视为任意许可的覆盖源；没有覆盖本地修改。较旧 `cdca914…` 更新 |
| [OpenFalcon](https://github.com/POSC-PMC/OpenFalcon/tree/71ad42f5cf53e28aea86b348c7aff74135e9e564)，`main`，`71ad42f5cf53e28aea86b348c7aff74135e9e564` | 直接相关，203 个 blob；逐段核对 runtime 信息、storage 注册/返回、IME 结果与上下文、HTTP redirect、KV 延迟提交 | 根 MIT（OpenPenOS Contributors），第三方目录另有许可；本轮不复制运行时、不下载 native 库，不把 README 的兼容宣称当作本机实测。较旧 `193670e…` 更新 |
| [OpenFalcon-SDK](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/b6b0ad5685118c0dea333ae84838b1dfd78d01ea)，`main`，`b6b0ad5685118c0dea333ae84838b1dfd78d01ea` | 直接相关，152 个 blob；核对 SDK runtime、KV、IME、events、net/SSE、media、native 发现、intent 和编译器边界 | 根 MIT（OpenPenOS / POSC-PMC Contributors）；可用契约作为独立实现线索。没有引入其全局发现、默认值、UI/CLI/编译二进制；与旧记录相同修订 |
| [OpenPenOS](https://github.com/POSC-PMC/OpenPenOS/tree/fef1755f3f257732b435494139daadc4cb370995)，`main`，`fef1755f3f257732b435494139daadc4cb370995` | 平台背景相关，114 个 blob；核对 README 分层、X3S profile、openpen-aid 的 HTTP+NDJSON 服务边界 | 完整 tree 未见统一 LICENSE/COPYING/NOTICE；README 将部分独立组件标作 MIT，不等于全仓统一授权。不融合 OS 安装、引导、驱动、系统服务部署或模型。较旧 `64e9aa2…` 更新 |
| [piliplus-openfalcon](https://github.com/POSC-PMC/piliplus-openfalcon/tree/304521bc365c4966c3e13cc3fb2de5f9697e6e27)，`openfalcon`，`304521bc365c4966c3e13cc3fb2de5f9697e6e27`，fork | 应用示例相关，2,143 个 blob；核对 PEN_PORT、播放器尺寸/解码器适配、音量串行写入、Linux runner 的返回/触控桥 | 根 GPLv3；PEN_PORT 明确继承基线与 cnativeapi/nativeapi-core 的两份 MIT 声明，已核对。平台播放器、GTK/Flutter、业务服务与资源不搬入通用 QuickJS SDK；与旧记录相同修订 |

6/6 均与词典笔生态有关，没有因缺统一许可将其从清单隐藏；“直接契约”“平台背景”“业务应用示例”分别决定读取深度与采用边界。固定 SHA 来自 commit 响应，不以 `pushed_at` 代替修订或研究时间。

## 源码事实与现有 SDK 对照

### 运行时、存储和缺省值

- [OpenFalcon runtime 原生实现](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L7732) 的 `screenWidth/screenHeight` 取逻辑窗口尺寸或当前 profile；另报告 renderer、GPU、内存预算等。它们是宿主提供的事实/配置，不能当作 raw 触控矩阵、实际可绘制布局或实际呈现帧率。
- [上游 SDK runtime](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/runtime.ts#L5) 在 native 缺失时填充 800×254、特定平台和版本等默认值；[device](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/device.ts#L57) 会默认电量 100、音量 50 等。本地 `createOpenFalconSDK` 保持未知为 null，不继承这些值；`supports()` 仍不从宿主 capability 字符串猜测完整 SDK port。
- [原生 storage](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L4755) 的 `getItem` 对不存在返回 null、`setItem/removeItem` 返回 undefined；[注册表](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L6676) 给出实际方法名。[DomBridge](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/dom/dom_bindings.cpp#L2031) 的 KV 是内存 map，合并约 300ms 后写临时文件/rename，错误没有传回 setter；本地写后读回不能升级为磁盘持久化保证。已有 adapter 已覆盖核心读写，不重复实现同名 KV。
- [上游 KV 页状态](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/kv.ts#L128) 的 `definePageState` 展示小内存后台回收需求，但其 JSON 失败回默认值、写入错误吞掉的行为不应进入通用存储。业务 schema、迁移与恢复必须明确；现有私有 data 卷已能承载应用自己的快照，不新增 OpenFalcon 专属 tmp URI 依赖。

### 输入、网络、事件与媒体

- [原生 openIme](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L8994) 检查前台与 context generation，返回 Promise，成功值为 `{confirmed,text}`；返回值没有公开 uuid 或 close handle。[上游 device.openIme](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/device.ts#L194) 也没有超时/取消 handle，不能仅凭 Promise 形状接成本地键盘的 close/destroy 完整契约。
- [原生 global IME 路径](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L475) 则返回 UUID，向一次性 callback/global event/$falcon trigger 派发；`closeTextEdit(uuid)` 为另一条明确路径。事件重入、重复结果、callback 与 signal 并存必须单独验证，不能把 `openIme` 与原厂信号混合猜测。
- [原生 HTTP request 的 FOLLOWLOCATION](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L2102) 与 [stream 路径](https://github.com/POSC-PMC/OpenFalcon/blob/71ad42f5cf53e28aea86b348c7aff74135e9e564/src/jsapi/system_jsapis.cpp#L2270) 均设置为 1。本地网络向 transport 传 `redirect:'error'`，但不会神奇改变 native；保持 `createOpenFalconSDK` 不默认绑定该 HTTP。普通 request 的逻辑 abort 与真正停止底层 I/O 也须分开。
- [上游 net.fetchSSE](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/net.ts#L205) 给出 SSE 多行、event/id/retry 和分片文本的需求线索。其无 TextDecoder 时 `String(chunk)` 不构成 ArrayBuffer 的 UTF-8 解码，buffer/dataLines 未见限额，EOF 还会 flush；这些行为不整体照搬。通用 parser 只处理已解码文本，transport 负责增量 UTF-8 解码、分片尾部字节、HTTP 状态/内容类型、重定向拒绝与底层取消；不把 SSE 当成 NDJSON。
- [events](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/events.ts#L21) 的应用内 EventBus 与跨应用 broadcast 是两层；[intent](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/intent.ts#L131) 的 onIntent 用 token 退订且可能同步派发。现有 `createPageScope.listen` 针对 on(name, callback)/off(name, callback)，不自动适配 token 或跨应用 grant。暂不扩成隐式系统总线。
- [SDK media](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/media.ts#L35) 的 `playFile`/UUID 与本地 smta/MPP 的返回码和参数不同；保留端口边界，不把 soundPlayer 别名塞进既有音频 bindings。
- [PiliPlus 播放器适配](https://github.com/POSC-PMC/piliplus-openfalcon/blob/304521bc365c4966c3e13cc3fb2de5f9697e6e27/lib/utils/pen_player_compat.dart#L1) 显式限定其 libmpv 0.35 解码方法、尺寸约束；[音量写队列](https://github.com/POSC-PMC/piliplus-openfalcon/blob/304521bc365c4966c3e13cc3fb2de5f9697e6e27/lib/utils/pen_system_volume.dart#L59) 串行提交、失败后允许下一请求。采用“有界尺寸/串行资源操作”的评审原则，不复制 Dart/Unix socket 或把该解码器选项推广给 Falcon MPP。其 [runner](https://github.com/POSC-PMC/piliplus-openfalcon/blob/304521bc365c4966c3e13cc3fb2de5f9697e6e27/linux/runner/my_application.cc#L23) 处理 GTK 返回/触控，不是通用 Vue 页面输入。

### 设备、布局和构建

- [Notes 运行时证据](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/chezixiang/rk3562-app/firmware-js/runtime.md#L3) 区分容器、旧 JSAPI bridge、原生模块与页面/服务上下文；[S7P 观察](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/chezixiang/s7p/field-observations.md#L5) 明确反序列化不等于模块执行、透明截图不等于物理黑屏。沿用这些证据分级，不能由“同 SKU”补填别的任务结果。
- [YDX7P 笔记](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/HuaYuCastle/YDX7P/应用开发踩坑总汇.md#L41) 对 `vh/vw` 的限制已标作该固件作者记录、截图未附；不是全型号禁令。当前任务的 X7 Pro 应用/miniapp 证据优先级保持计划约定；布局使用已验证的弹性/百分比/vw/vh，未知 renderer 单独确认。逻辑尺寸、真实布局与 raw 触控不互代。
- [BC5 编译器](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/compile-bc-v5.ts#L82) 与 [BC1 fallback](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/stub-bc-v1.ts#L3) 属于两种产物策略。BC1 fallback 使用特定 BigNum tag 布局，且仅显示安装/更新提示；不能把通过首字节检查说成业务应用已兼容原厂宿主。没有下载 WASM 或切换现有构建器。
- [OpenPenOS 服务说明](https://github.com/POSC-PMC/OpenPenOS/blob/fef1755f3f257732b435494139daadc4cb370995/services/openpen-aid/README.md#L36) 是 Unix socket HTTP+NDJSON，模型与硬件服务属于 OS。它能作为将来 scanner/recorder 的显式 adapter 线索，不把本地回环 HTTP 或 SSE 接口猜成 Unix socket 支持。

## 针对实际缺口的实现建议

下列方法签名是本项目的设计建议，不是伪装成上游已有 API。除单列实现记录外，尚未实现或实机验证。

| 优先级 | 本地可核对的缺口 | 最小建议与验收 |
|---|---|---|
| 1 | HTTP 已有 request/download/WebSocket，但缺少可复用 SSE 文本解析；流业务容易自己无限拼字符串 | `createSseParser({maxLineChars?, maxEventChars?, onEvent}) -> {push(text): void, finish(): void, close(): void}`。只接受字符串；处理开头 BOM、LF/CRLF/CR 跨片、注释、多行 data、空行分发、id 的 NUL、EOF 丢弃未终止事件、明确 retry 合同；限制行和事件，异常后关闭，阻止重入。依照上文 net.fetchSSE 的需求独立实现，先不增加宿主流 transport |
| 2 | `createPageScope.after(ms, fn)` 只调 callback，外部自行包 sleep Promise 时卸载可能只清 timer 而永远 pending | 扩充 `scope.wait(ms: number): Promise<void>`；仅定时到期 resolve，scope.dispose 后立即以 ECLOSED reject 所有等待，销毁后调用同步/异步失败语义统一；不把卸载当作成功，不修改 after 既有行为。来源为上游 [runtime.sleep](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/runtime.ts#L85) 与 Notes 生命周期；本地 core 第 43–95 行已具备资源持有框架 |
| 3 | 本地 `OpenFalconRuntimeInfo` 过滤掉宿主报告的内存预算/renderer，应用难以区分未知和可用预算 | 追加独立 `runtime.resources(): {renderer: string|null, gpuAccelerated: boolean|null, jsHeapLimitBytes: number|null, imageCacheMaxBytes: number|null, maxIdleBackgroundApps: number|null} | null`。只投影宿主原始合法字段并返回新对象，缺失/非法字段不填默认值；不据此自动加载二进制或调系统。证据为原生 runtime 第 7766–7773 行 |
| 后续独立适配 | 本地键盘会话的 close/destroy 契约与 Promise openIme 不匹配 | 仅针对核实后的 `global.startTextEdit` / `closeTextEdit(uuid)` 设计显式 adapter，或等待宿主提供公开会话句柄。验同步完成、双路通知、超时、前后台切换、generation、关闭失败、卸载后迟到结果；没有证据时不提供“取消成功”假接口 |

暂不建议为了覆盖清单而添加 OS、桌面、模型、系统配置或第三方服务专用模块。现有 data 私有卷、KV、资源生命周期、二进制窗口和帧证据统计已覆盖的原则不重复造一层。

## 本轮落地：有界纯文本 SSE parser

`dictpen-lib/http` 新增 `createSseParser`，类型为 `SseEvent`、`SseParserOptions`、`SseParser`。它来自上述需求核对后的独立状态机设计，没有复制上游 `fetchSSE` 实现。其余建议仍未实现。

```ts
import { createSseParser } from 'dictpen-lib/http'

const parser = createSseParser({
  maxLineChars: 8192,
  maxEventChars: 65536,
  onEvent(event) {
    // 同步消费已解码文本；event.data 可为空，不特殊解释 [DONE]。
    consume(event.event, event.data, event.id, event.retry)
  }
})
// 经独立 transport 与有状态 UTF-8 decoder 解码后逐片传入：
parser.push('id: 1\ndata: hello\n\n')
parser.finish()
```

- `push(text)` 仅接受原始 string，不转换 ArrayBuffer/TypedArray/对象。只移除流开头的一个 BOM；空 push 不消耗开头状态。支持 LF、CRLF、CR，包括 CR/LF 跨片。
- 以空行分发已有 data 字段的事件，data 行用 LF 连接；`data:` 也会产生空 data 事件。事件类型缺省/空值为 `message`；忽略冒号注释和未知字段，只去掉冒号后的一个 ASCII 空格。
- 每个事件都有 `id`，初值为空；合法 id 持续到后续事件，NUL id 整字段忽略，空 id 重置。`retry` 是可选的最近有效纯十进制非负安全整数，单位毫秒并持续到后续 data 事件；无效字段不覆盖旧值。id-only/retry-only 不产生事件。没有自动重连或重试计时，也不向调用者提供无 data 的独立 retry 通知。
- `finish()` 丢弃没有以空行完成的尾行/事件并关闭，不在 EOF 补发。`close()` 丢弃状态且幂等，可在回调内调用以停止当前 push 的剩余文本；随后 push/finish 为 ECLOSED。
- 默认行上限 8,192、事件上限 65,536，二者可独立配置为 1–1,048,576 的整数。长度按 UTF-16 code unit 计；行不含 CR/LF，事件为自上一空行后所有非换行字符之和（含注释、字段名和未知字段，不含开头 BOM）。先限额再追加，避免跨片无限积累；调用者传入的原字符串及其主动保存的事件不计为 parser 自身缓存。
- 非文本输入为 EINVAL；超限为 ENOSPC。二者均立即关闭且清理状态。回调必须同步；同步异常会清理后报不含原错误内容的 EIO。回调内 push/finish 属 EBUSY 并关闭；即使回调捕获它，外层也不继续派发剩余输入。接口不等待异步回调；异步业务自行排队并持有自己的生命周期。
- 不依赖 Node、DOM、native、TextDecoder 或网络全局。transport 仍需独立证明来源、redirect、HTTP/SSE 状态和内容类型、真正 abort，并提供跨字节片正确的增量 UTF-8 decoder；此 parser 不使 OpenFalcon 原生 HTTP 自动满足这些条件。

验证记录（2026-12-20）：先运行 `node --test test/sse.test.mjs`，14 项均因公共 `createSseParser` 不存在而失败；实现后直接 `node node_modules/typescript/lib/tsc.js` 通过，随后同一测试 **14/14 通过**。测试包含每个双片切分点和逐 UTF-16 code unit 分片、混合换行/BOM、多行与空 data、id/retry、EOF、限额、配置与输入拒绝、回调异常、重入和回调关闭。未运行全套测试，集成与设备验收由上层任务分别记录。

## 验证与限制

- 组织仓库与公开成员均按空页/无 next 终止；6 个默认分支固定 SHA，6 个递归 tree 均未截断。
- 取得 12 个根 README/许可/移植说明文本与 30 个定向文本样本（含 2 份子组件许可），核对关键契约片段；没有声称逐行阅读全部 2,803 个文件。临时 raw 连接重置/连接超时在同 URL 重试后成功，最终选定文本无未取得项。
- 未探测成员隐私设置，未使用贡献者身份推断成员；未列举私有资料。目录作者、版权声明与公开成员是不同证据。
- 本轮来源调查不执行上游构建/测试、不连接设备，不新增任何实机能力声明。旧文档的实测结果仍以其原包、设备和范围为准。
- 没有复制上游实现进入 SDK；本轮 SSE 工具为独立实现并有上述 RED/GREEN 记录。许可冲突、OS 子组件细分授权、未验证 transport/IME 都保留为明确边界。
