# 社区内容融合总索引

本轮以“一套业务源码，多设备、多框架出包”为目标，将公开资料转化为可核实的构建/运行时契约和通用能力，而不是把不同项目的源码、原生库、业务或系统组件合并进一个包。

## 来源覆盖

| 主体 | 公开范围 | 详细处置 |
|---|---|---|
| POSC-PMC | 6 个组织仓库；公开成员接口返回 0 | [完整清单、固定修订与契约](sources-posc-community.md)；旧适配见 [OpenFalcon 接入](posc-integration.md) |
| ls-jl | 个人账号，29 个仓库；组织成员概念不适用 | [29 项清单与 15 项相关来源](sources-lsjl-community.md) |
| penosext | 12 个组织仓库、3 个公开成员；成员自有公开仓库 104 个，明确相关 5 个 | [仓库、成员、分页与筛查台账](sources-penosext-community.md) |
| docs.posc.net | 登录后首页与侧栏 122 个唯一页面均取得，共 123 页 | [栏目采用、契约差异与快照](sources-posc-docs.md) |

以上共 47 个主体所属仓库条目及 104 个成员仓库筛查条目；有重复/fork 与同内容修订，不能将条目数说成独立实现数。API 分页、源码深读、README 筛选、发布附件和私有包分别记账。隐藏成员不可从公开接口得出；未取得 README 的项目继续明确标记，未宣称全仓逐行审计。Cloudpan 已优先检查，但本轮未下载其 release 中的固件或工具链附件，不能由 PenX7 标签推定 X7 Pro API/ABI。

## 融合到代码的能力

| 当前入口 | 本轮行为 | 来源需求与独立验收 |
|---|---|---|
| `dictpen-lib/http` → `createUtf8Decoder` | 严格增量 UTF-8，跨分片只保留未完成前缀，累计输入预算与错误终态 | ls-jl Bashi 原始字节返回、PenChat chunk 路径；12 项分片/错误测试 |
| `dictpen-lib/http` → `createSseParser` | 已解码文本的有界 SSE 状态机，处理任意分片、混合换行、多行 data、id/retry 和 EOF | OpenFalcon-SDK 与 miniapp 的流处理需求/反例；14 项测试 |
| `dictpen-lib/media` → `encodeSystemMediaKey` / `decodeSystemMediaKey` | 无 I/O 的 sp1 五段身份 codec，有界、严格 Unicode 与安全整数校验 | 文档站系统媒体契约；4 项测试及畸形 Unicode 回归 |
| `dictpen-lib build` | 设备与框架组合独立 staging、工具链、验包和产物回执 | [多框架构建说明](multi-framework-build.md)，保留旧 Falcon；OpenFalcon 对应 [真实构建契约](openfalcon-build-contract.md) |

解析工具不建立 HTTP 连接，不增加磁盘 I/O，不决定重连或模型业务。[OpenFalcon runtime adapter](posc-integration.md) 与新框架构建器也分属两个层面：前者处理注入模块契约，后者处理源码与包，不代表任何固件已经安装相应宿主。

字节流可按以下方式组合；`onBytes` 是应用自己已验证的流式端口，不是 SDK 新增的 HTTP 方法：

```ts
import { createUtf8Decoder, createSseParser } from 'dictpen-lib/http'
const decoder = createUtf8Decoder({ maxBytes: 1024 * 1024 })
const parser = createSseParser({
  onEvent(event) { consume(event.data) }
})
function onBytes(chunk) { parser.push(decoder.push(chunk)) }
function onComplete() { parser.push(decoder.finish()); parser.finish() }
function close() { decoder.close(); parser.close() }
```

调用方先验证 HTTP 状态、SSE 内容类型、来源、重定向、真实底层取消和 TLS，再交付分块。错误或页面退出时关闭两层；不自动重试有副作用的请求。既有 `network.request` 不因新增解析器而变成流式 API，不能把完整响应切块后声称真 streaming。

## 保留为独立边界

- `network.requestStream`、`data.batch`、额外显示 profile 校验与 scanner 会话工厂仍是文档中的设计建议，未作为虚假可用入口导出。
- 原厂异步位置参数 storage、对象参数 bridge、OpenFalcon 同步 KV 分开；FileSystem、Database 和 Bashi HTTP 不按同名猜 adapter。
- LVGL/WPE/Flutter、系统镜像、驱动、OS 服务、账号、聊天和媒体业务不进入零侵入通用 SDK。不同框架 native 库不因 CPU 相同就共享。
- 上游缺许可、模板 MIT/GPL 冲突、UNLICENSED 包和已有 SDK 元数据许可差异均单列。原创通用工具没有复制这些实现；本轮不重新授权第三方内容。
- 不新增设备默认尺寸、旋转、触控节点、服务 appid 或固件能力表。X7 Pro 的已有观测继续限于原设备/固件，设备操作按先感知、后动作、独立验证与可回滚执行。

增量复核：[公开仓库](community-update.md)、[POSC](recheck-posc.md)、[ls-jl](recheck-lsjl.md)、[penosext](recheck-pen.md)、[公开成员](recheck-members.md)、[成员项目文件](recheck-member-files.md)、[panderQWQ](sources-panderqwq.md)、[宿主](recheck-host.md)、[实践](recheck-practice.md)、[页面](recheck-ui.md)。阶段性调查不取代[主线验收](handoff-main.md)。
