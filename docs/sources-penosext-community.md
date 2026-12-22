# penosext 社区来源调查与 SDK 采用建议

调查日期：2026-12-20（Asia/Shanghai）。任务引用：Timeline `tree-65c768d856a30017` / `inventory`。本页是公开资料的独立事实总结，不包含上游实现副本；“建议”均未在本任务中实现。

后续主任务已将优先解析需求拆为两个公共工具：`dictpen-lib/http` 的严格 `createUtf8Decoder` 与有界文本 `createSseParser`。下方 `createSSEDecoder` 是调查阶段提案，不是最终导出名称；最终接口、分层预算和验收见 [融合总索引](community-fusion.md)。扫描会话等其余提案仍未实现。

## 范围、方法与证据等级

按[社区融合计划](plan-community-fusion.md)及本地已安装的 `haasui-falcon-app`、`firmware-api-evidence`、`x7pro-field-notes` 引用开展。先核对 [SDK README](../README.md)、现有 HTTP、存储、媒体和页面生命周期入口，再盘点公开仓库。资料冲突仍遵循本次任务的 **X7 Pro Cloudpan > penosext/miniapp > 上级 SDK** 顺序；排序不意味着前一来源对每个问题都有答案。

- GitHub 匿名 REST API 判定 `penosext` 为 Organization。组织仓库和公开成员列表请求至空终页；成员仅枚举其个人自有公开仓库（含 fork），没有继续枚举成员所在组织或那些组织的成员。
- 12 个组织仓库分别取得默认分支的 commit SHA 和对应递归 Git tree；全部 `truncated=false`。以下采用点的文本均按 commit SHA 读取，不使用浮动分支作为契约依据。成员候选用 `git ls-remote` 固定修订后读取 raw 文本，减少共享匿名 API 配额消耗。
- 成员筛选首先覆盖全部 104 个仓库的 API 名称、描述和许可元数据，再探测根目录 `README.md`、`readme.md`、`README.MD`、`README`；连接失败作一次补查。成员非采用仓库的 README 仅作为发现阶段线索，不冒充固定修订源码评审。附录给出每仓筛选状态，缺失 README 不等于无相关代码。
- 证据类别：**API 元数据、固定修订静态文本/源码、上游自报观察**。没有构建上游、安装软件、下载固件/预编译文件、访问私有包、连接或操作设备；没有取得本任务新增的真机证据。缓存仅在已忽略的 `build/community-fusion/penosext/`，不作为公开源码交付。

## 分页覆盖

仓库页和成员页采样于 2026-12-20 07:45:22–07:45:59 UTC。每页 `per_page=100`；下表“终页”均为 HTTP 200 的空数组。非空首页没有 `rel="next"`，补查空页进一步核实终止。页面是动态快照，不承诺调查后新增项目也已覆盖。

| 枚举对象 | API 与参数 | 各页数量 | 结论 |
|---|---|---|---|
| 组织公开仓库 | [page=1](https://api.github.com/orgs/penosext/repos?per_page=100&page=1)、[page=2](https://api.github.com/orgs/penosext/repos?per_page=100&page=2) | 12、0 | 12 仓覆盖；包括 fork；非空列表全部 `private=false` |
| 组织公开成员 | [page=1](https://api.github.com/orgs/penosext/public_members?per_page=100&page=1)、[page=2](https://api.github.com/orgs/penosext/public_members?per_page=100&page=2) | 3、0 | 仅公开 membership，不推断隐藏成员 |
| langningchen 自有公开仓库 | [page=1](https://api.github.com/users/langningchen/repos?type=owner&sort=full_name&per_page=100&page=1)、[page=2](https://api.github.com/users/langningchen/repos?type=owner&sort=full_name&per_page=100&page=2) | 60、0 | 60 仓元数据覆盖 |
| qq112293 自有公开仓库 | [page=1](https://api.github.com/users/qq112293/repos?type=owner&sort=full_name&per_page=100&page=1) | 0 | 首页即终页；不据此推断账号没有私有仓库 |
| wyxdlz54188 自有公开仓库 | [page=1](https://api.github.com/users/wyxdlz54188/repos?type=owner&sort=full_name&per_page=100&page=1)、[page=2](https://api.github.com/users/wyxdlz54188/repos?type=owner&sort=full_name&per_page=100&page=2) | 44、0 | 44 仓元数据覆盖 |

身份交叉核对：[组织 profile API](https://api.github.com/users/penosext) 自报 `public_repos=12`；公开成员为 [langningchen](https://github.com/langningchen)、[qq112293](https://github.com/qq112293)、[wyxdlz54188](https://github.com/wyxdlz54188)。没有使用邮箱、设备标识或非公开成员资料。

## 全部 12 个组织仓库

“未识别”表示 GitHub 仓库元数据 `license=null`，不是授予复制权。“tree 项”包含目录和文件，仅用于核对枚举结果，不代表已逐行阅读所有文件。

| 仓库、固定修订（可点击） | 默认分支 / tree 项 | 许可证据 | 采用点与边界 |
|---|---|---|---|
| [Cloudpan · 29afcd6353f0350a8cbec53e3954884a6c6149da](https://github.com/penosext/Cloudpan/tree/29afcd6353f0350a8cbec53e3954884a6c6149da) | main / 11 | 根 LICENSE 为 GPL-3.0 | 优先检查的资源站；采用资料出处和按型号分组的发现方式，不把 release 附件当已审源码或跨机型 ABI 证明。详见下节。 |
| [miniapp · 4e6c29215091d6c523f998beb9dd6467587480fe](https://github.com/penosext/miniapp/tree/4e6c29215091d6c523f998beb9dd6467587480fe) | main / 288；fork | 根 LICENSE 为 GPL-3.0；所阅业务文件头为 GPL-3.0-or-later | 重点静态评审 native 模块注册、Fetch、IME、ScanInput、页面与构建。只做契约/反例总结，不复制 GPL 实现，不引入工具箱业务。 |
| [aiot-vue-cli · 1dee771914ed32cf9e4a522dcb14216444dcaf44](https://github.com/penosext/aiot-vue-cli/tree/1dee771914ed32cf9e4a522dcb14216444dcaf44) | master / 212 | API 未识别；package.json 自报 MIT；根 tree 没有 LICENSE | `package.json` 为 1.0.32；核对 QuickJS 版本、bigNum、manifest 和 AMR 打包契约。SDK 已有独立 Node 18 构建编排，不再内置一份 CLI 或捆绑其二进制。根 README 两次连接失败，读取了包配置及三个构建步骤文本。 |
| [apftool-rs · cb6c596945d5b46eab18be77d7d8694249299b3e](https://github.com/penosext/apftool-rs/tree/cb6c596945d5b46eab18be77d7d8694249299b3e) | main / 23；fork | API 与 README 声明 Apache-2.0；LICENSE 路径存在但两次正文连接失败 | RKFW/RKAF 镜像打包/拆包工具。README 已核；不属于应用通用运行时，不纳入 SDK，也未读取/生成镜像。 |
| [AliOS-Things · b723d9cb8f3cec33069f13de6b1c5381ca93cc33](https://github.com/penosext/AliOS-Things/tree/b723d9cb8f3cec33069f13de6b1c5381ca93cc33) | aos2.0.0_qcom / 2393 | 根 LICENSE 为 Apache-2.0 | README 明确为 Qualcomm 定制 AliOS Things 分支；不能据名称推广成 Linux Falcon 用户态 API。仅背景索引，不移植系统层。 |
| [youdao-pen-loli · 878dae270e59e552b22e11157a2a50b8a0e61d54](https://github.com/penosext/youdao-pen-loli/tree/878dae270e59e552b22e11157a2a50b8a0e61d54) | main / 9 | 未识别，根 tree 无 LICENSE | README 和 docs 为应用介绍/分发与服务入口，不是 LoliAPP 源码库。不搬运服务或系统修改流程；公开成员的 LoliAPP 源码另列。 |
| [YDpen-3rd-applist · 3de7a4b2397852120c253aef64f5c1fe8389e85a](https://github.com/penosext/YDpen-3rd-applist/tree/3de7a4b2397852120c253aef64f5c1fe8389e85a) | main / 24 | 未识别，根 tree 无 LICENSE | 根 README 只有 miniapp 汇总说明；tree 有应用/开发者目录，是后续发现入口，不是 SDK 功能证据。本轮不沿目录递归扩散新人员。 |
| [miniapp-template · 63cbf39e076efd40760d43059077e86146d2a631](https://github.com/penosext/miniapp-template/tree/63cbf39e076efd40760d43059077e86146d2a631) | main / 366；fork | **冲突**：根 LICENSE/API 为 MIT，README 声称 GPL-3.0，内含来自 GPL 项目的文件 | 可采用“UI/native 分层和目标矩阵”的方法描述；不能把整仓当成干净 MIT 模板复制。四机型表仅上游声明；X7 Pro 不在该表内。 |
| [miniapp-package-template · 9a25498de2ad2ca2e45bccac2389d66ec968d589](https://github.com/penosext/miniapp-package-template/tree/9a25498de2ad2ca2e45bccac2389d66ec968d589) | main / 16 | API 未识别；README/package 标明 UNLICENSED、private | 契约分离、显式 exports/dependencies 可作设计参考。运行时包不在公开仓库列表中；未尝试 GitHub Packages 登录或安装。 |
| [miniapp-app-template · 37504c81335957ef47958cb7c18e3204412ce931](https://github.com/penosext/miniapp-app-template/tree/37504c81335957ef47958cb7c18e3204412ce931) | main / 19 | API 未识别；README/package 标明 UNLICENSED、private | 独立 app manifest 与 `nativePackages` 列表可作证据。`read:packages` 与 Vue 3/新版 CLI 依赖不证明其可替代当前 SDK 的 Falcon 构建链；不宣称公开依赖已可下载。 |
| [penosext.github.io · d8c0f53f8dc9302fc3db9bda26675d2041644e2d](https://github.com/penosext/penosext.github.io/tree/d8c0f53f8dc9302fc3db9bda26675d2041644e2d) | main / 24 | 未识别，根 tree 无 LICENSE | 官网入口，根 README 仅项目名；不作为固件接口证据。 |
| [dictpen-vm · c75b86e8a613627dd655d780242a3787673129b5](https://github.com/penosext/dictpen-vm/tree/c75b86e8a613627dd655d780242a3787673129b5) | main / 2622 | API 未识别，根 tree 无 LICENSE；README 另说明镜像权属 | 采用“模拟器行为与物理硬件能力分开验收”的边界。README 和能力盘点已核读；未运行 bootstrap、VM 或下载固件，不能把模拟器兼容列表提升为实机支持表。 |

## 优先来源：Cloudpan 的实际覆盖

固定修订 [README](https://github.com/penosext/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/README.md) 仅说明 POSC 资源站并指向站点；[repo 清单](https://github.com/penosext/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/repo) 包含 `penosext/Cloudpan` 和 `lbdl0030/dictpen-rootfs` 两项。它们是聚合来源，不是这里自动扩展的全部审查对象。

[前端 fetchRepoList/fetchReleases](https://github.com/penosext/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/js/app.js#L130-L172) 读取仓库清单，再请求各仓 releases 并呈现 assets。因此默认分支 11 项 tree 中没有找到 X7 Pro API 文档这一事实，不能等价为 Cloudpan 所有 release 附件都不含文档。本轮没有获取任何附件。

[公开 Releases Atom](https://github.com/penosext/Cloudpan/releases.atom) 本次返回 8 项：`simulator`、`PenP5`、`PenX7`、`PenX5`、`PenS6Pro`、`toolchains`、`cloudpan`、`PenA6Pro`。其中 [PenX7](https://github.com/penosext/Cloudpan/releases/tag/PenX7) 正文为空，名称 **PenX7 不等于已证实 X7 Pro**。Atom 是可变发布元数据，不是 commit 绑定的源码，也不构成完整历史 releases/assets 分页覆盖。本页仅对组织仓库与公开成员宣称已完成分页。

结论：优先查询顺序已执行；Cloudpan 目前能确认的是资料分发入口，仍缺当前 X7 Pro 固件与具体 API 的对应文本/实测证据。没有通过下载固件或工具链填补该缺口；不根据型号名称自动设置 ABI、屏幕、触控或 QuickJS。

## miniapp、SDK 与新模板的契约核对

### 1. 模块属于应用包，不是固件通用内建

[组织 fork 的注册文件](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/JSAPI.cpp#L11-L37) 注册 `langningchen`，导出 `AI`、`IME`、`ScanInput`、`Shell`、`Update`。而[原作者同名仓库](https://github.com/langningchen/miniapp/blob/17d3a7e418358118fc74a01ede11561923a3c6e1/jsapi/src/JSAPI.cpp#L27-L41) 只导出前三项。这是实际源码差异，不能仅因仓库同名或 fork 关系而认为接口相同。

因此 SDK 不应静态导入 `langningchen`、`bridge` 或 `@penosext/*`。适配由消费应用显式注入，缺模块/缺导出返回 `ENOTSUP`；业务 API、Shell、应用更新器与系统改动不纳入通用 SDK。现有 [createMedia](../features/media/universal/media.ts) 的显式 bindings/ports 和 [createFalconTransport](../features/http/universal/network.ts) 的显式 HTTP 注入应保留。

### 2. 网络流处理可提炼通用能力，但实现不能照搬

[Fetch.hpp](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/Fetch.hpp#L52-L74) 的选项含 `stream`、`streamCallback`、秒级 `timeout`、`cancelled`，重定向默认为允许。[Fetch.cpp](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/Fetch.cpp#L52-L77) 每次回调新建字符串流，只转发以 `data: ` 开头的片段；没有保存上一次 chunk 的半行，也没有按 SSE 空行拼接事件，不能假定一次 curl 回调就是完整消息或完整 UTF-8 字符。

另一处[请求配置](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/Fetch.cpp#L104-L117) 显式关闭了 TLS 证书/主机校验。SDK 接入时不得继承该行为；这里只记录独立接口需求和反例，不提供该网络层的复制实现。当前 SDK 精确来源、禁重定向与有界请求的约束保留。

### 3. 扫描与输入法存在业务副作用，不是现成 adapter

[JSScanInput](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/ScanInput/JSScanInput.cpp#L25-L67) 的 `initialize()`/`deinitialize()` 为 Promise 方法，通过 `scan_input` 发布文字；但[后端](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/ScanInput/ScanInput.cpp#L21-L64) 轮询系统历史数据库，且命中时启动固定 appid 的特定页面。这不是只读事件订阅；不得直接实现成 SDK `ports.scanner` 的默认后端，也不应为扫描增加周期性系统数据库 I/O。

[JSIME](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/IME/JSIME.cpp#L109-L119) 的 `getCandidates`、`updateWordFrequency`、`splitPinyin` 是拼音候选引擎，区别于 SDK `keyboard.open` 使用的系统文本编辑器。它们不是替换系统 IME 完成/取消时序的证据。现有页面卸载、UUID/generation 去重、离开 signal 栈后关闭 IME 的边界保留。

### 4. 构建配置不是型号兼容结论

[miniapp CMake](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/CMakeLists.txt#L6-L24) 要求显式工具链并链接 curl/sqlite；[qjsc 步骤](https://github.com/penosext/aiot-vue-cli/blob/1dee771914ed32cf9e4a522dcb14216444dcaf44/src/steps/qjsc.js#L13-L33) 读取 package quickjs 选项，默认版本 `20200705`、bigNum 为 false。这能解释构建输入，不证明任意目标固件能执行输出。

[miniapp-template 设备表](https://github.com/penosext/miniapp-template/blob/63cbf39e076efd40760d43059077e86146d2a631/README.md#L7-L14) 将 ARMv7/uClibc、ARMv7/glibc、AArch64/glibc 分开；可采纳区分方法，不能把表中的机型名称映射为当前 SDK 新 target。该模板 [MIT LICENSE](https://github.com/penosext/miniapp-template/blob/63cbf39e076efd40760d43059077e86146d2a631/LICENSE) 与 [README 的 GPL 声明/来源](https://github.com/penosext/miniapp-template/blob/63cbf39e076efd40760d43059077e86146d2a631/README.md#L116-L125) 存在冲突；上级 SDK 材料和 vendor 文件应分别核许可，不能靠根许可证统一重标。

新 [package manifest](https://github.com/penosext/miniapp-package-template/blob/9a25498de2ad2ca2e45bccac2389d66ec968d589/miniapp.package.json) 显式列出 `runtimeApi`、`module`、`contract`、`native.exports` 和 `supportedPlatforms`；[app manifest](https://github.com/penosext/miniapp-app-template/blob/37504c81335957ef47958cb7c18e3204412ce931/miniapp.app.json) 列出 nativePackages。[README](https://github.com/penosext/miniapp-app-template/blob/37504c81335957ef47958cb7c18e3204412ce931/README.md#L3-L19) 明确 UNLICENSED 和包读取凭据要求。本轮只核公开模板，未核验这些包的可用性、完整接口、ABI 或许可证；`supportedPlatforms: ["*"]` 只是模板值，不能提升为设备覆盖证据。

## 公开成员的直接相关仓库

固定 SHA 来自本轮 `git ls-remote`，相关 README 按 SHA 重取。只有下表 5 仓由描述/README 明确确认词典笔关系；未把通用 Linux/Android、网盘、竞赛或 iOS 工具据想象扩成词典笔依赖。

| 仓库、固定修订 | 关系与已读证据 | 许可与处理 |
|---|---|---|
| [langningchen/miniapp · 17d3a7e418358118fc74a01ede11561923a3c6e1](https://github.com/langningchen/miniapp/tree/17d3a7e418358118fc74a01ede11561923a3c6e1) | 原作者工具箱；固定 README、Fetch.cpp、JSAPI.cpp 与 LICENSE。与组织 fork 对照模块导出和网络反例。 | 根 GPL-3.0；源文件 GPL-3.0-or-later。事实总结，不复制实现。 |
| [langningchen/paper · 46a2251e5e894f3b589fabe62dc4dec7c67dc15b](https://github.com/langningchen/paper/tree/46a2251e5e894f3b589fabe62dc4dec7c67dc15b) | API 描述及 README 确认为词典笔 ADB 密码重置工具；固定 README、LICENSE。 | GPL-3.0；archived。属于设备访问/系统工具，不是应用 SDK API；不纳入。 |
| [wyxdlz54188/LoliAPP · f9a3dac4169e75308ee3443cb6731b9b4d1da292](https://github.com/wyxdlz54188/LoliAPP/tree/f9a3dac4169e75308ee3443cb6731b9b4d1da292) | 固定 README 与 docs/falcon/README。维护分支的计算器、媒体、聊天和文档索引；README 明确不是官方原版主线。 | API 未识别许可，根 LICENSE 请求 404；不复制源码/文档。只记录构建、持久化与证据等级线索。 |
| [wyxdlz54188/paper · 12b7e1d60dbe0a4b5a7644d5db6e22c3a36f7de7](https://github.com/wyxdlz54188/paper/tree/12b7e1d60dbe0a4b5a7644d5db6e22c3a36f7de7) | 前述工具的 fork；固定 README、LICENSE。 | GPL-3.0；同样不纳入 SDK，不因 fork 重复计为另一种运行时能力。 |
| [wyxdlz54188/PaperP · f0e72ebd6f0d9e6387de5ea670bb4d0d445c734c](https://github.com/wyxdlz54188/PaperP/tree/f0e72ebd6f0d9e6387de5ea670bb4d0d445c734c) | README 自述上述用途的 Python 版本。 | API 未识别许可，根 LICENSE 请求 404；仅列清单，不纳入。 |

LoliAPP 的 [README 构建段](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/README.md#L12-L20) 自报 Node 18 和单一版本来源，和当前 SDK 构建隔离方向一致；这不是本轮重现的构建结果。[Falcon 文档索引](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/docs/falcon/README.md#L1-L23) 自述整理自 docs.posc.net 且为另一工程的镜像副本，不能将其当成本轮已登录/覆盖官方站 112 页的证明。现有 SDK 也不需要引入聊天控制面、账号、消息模型或应用更新业务。

额外待核线索：`wyxdlz54188/POSCBBSFILE`（`6e25d91a6e44d392bc3ed2bd65ba780d10830c3e`）、`POSC_qexo`（`a6c4933a0655fac59d95dba85edf9550f4dc6ff1`）、`wyxdlz54188.github.io`（`2d9d6ad05640e177eda181fc9132f3aac5e7b154`）均取得公开分支 SHA，但四种标准根 README 请求全为 404。仅凭名称不能确认其中有可用 SDK 能力；未读其全 tree、资源或正文，不将其排除为“确定无关”，也不列为已评审相关实现。

## 对现有 SDK 最有价值的具体实现建议

### P1：有界增量 UTF-8 / SSE 数据解析器（优先）

**现有缺口。** [network.request](../features/http/universal/network.ts) 返回完整响应字节；[transfer.download](../features/http/universal/transfer.ts) 虽按 range 分块，但仍分配整个目标缓冲；[update.ts](../features/http/universal/update.ts) 只有内部整包 UTF-8 JSON 解析。当前没有公共的“接收任意边界字节、输出完整文本事件”能力。miniapp 的 Fetch chunk 处理正好提供真实使用需求和边界反例。

**建议签名（原创设计，不是上游已有接口）：**

```ts
interface SSEEvent { event: string; data: string; id?: string }
interface SSEDecoderOptions {
  maxLineBytes: number;
  maxEventBytes: number;
  maxBufferedBytes: number;
}
interface SSEDecoder {
  push(chunk: Uint8Array | ArrayBuffer): readonly SSEEvent[];
  finish(): readonly SSEEvent[];
  reset(): void;
}
declare function createSSEDecoder(options: SSEDecoderOptions): SSEDecoder;
```

独立纯计算模块，不引入 Node/DOM、网络连接或存储。实现时保留跨 chunk 的半字符、半行和未派发事件；支持 CR/LF/CRLF、注释、多条 data 合并、event/id；区分“连接结束”与“收到事件分隔空行”，明确定义 EOF 未闭合事件的丢弃规则。按 UTF-8 **字节**计量上限，输入视图保留 byteOffset/byteLength，`ENOSPC`/`EINVAL` 后终止当前 decoder，必须显式 reset 才能复用。不要把每个 chunk 直接 JSON.parse，也不要在每个 token 上写 KV。

**离线验收入口。** 同一事件在每一个字节边界拆分后结果相同；中文及四字节字符跨块、CRLF 跨块、多行 data、空 data、注释、不带空格的 `data:`、多个事件同块、非零偏移视图、截断/非法 UTF-8、超大单行/单事件/缓存、EOF 与 reset。传输层未来若新增 `requestStream`，另验背压、超时、取消和 close 后迟到回调；不得因为纯解析测试通过就声明 Falcon HTTP 支持流式读取。

### P2：将扫描端口的生命周期作为显式契约，而非接入系统历史轮询

[现有媒体 scanner](../features/media/universal/media.ts) 仅要求 `onText`/`offText`。如果后续应用需要懒启动的扫描后端，可以先定义可选的异步会话工厂：

```ts
interface ScannerSession { close(): Promise<void> }
interface ScannerPort {
  subscribe(onText: (text: string) => void): Promise<ScannerSession>;
}
```

这是候选扩展，不与现有 onText/offText 强行替换；已订阅、正在打开、页面退出、超时、释放失败和迟到文本必须分别定义，释放只作用于本会话。采用证据是 JSScanInput 的 Promise 初始化/销毁需求；**不采用**它的系统数据库路径、轮询、固定 appid 启动或词频数据。收益需等真实无副作用宿主端口证据出现后再实现，优先级低于 P1。

### 已有能力不重复建设

[core KV](../features/core/universal/core.ts) 已有有界 `stage`/`flush`，页面 [createFalconApp](../features/core/universal/falcon-app.ts) 已拥有 timer/RAF/事件与取消等待，媒体已提供系统 IME 会话控制。社区业务代码的高频持久化、页面 helper 或自绘键盘不构成再造一套库的理由。文档中把这些现有能力与采用建议区分，避免把“来源整理”计作新增实现。

## 许可、限制与交接

- 本轮仅新建本页；没有修改 SDK 代码、现有未提交文件、设备或 Git 历史，没有 commit、PR、push。
- 组织 12 仓和公开成员 3 人的分页盘点完成；成员 104 仓元数据筛选完成。README 最终状态、无 README 和连接失败逐仓列在附录。相关实现深读集中于 miniapp、其原作者版本与模板；没有宣称逐行审阅 6007 个 tree 项或所有历史分支/发布物。
- 组织树与源码固定修订；Releases Atom、API 仓库/成员快照是可变元数据。Cloudpan 的 X7 Pro 适用性、私有/受限包、成员非标准文档和隐藏成员都是覆盖边界。
- Apache/GPL/MIT/UNLICENSED 按各来源分别记录；模板许可矛盾未解决，apftool 的 LICENSE 正文连接失败保留为限制。本页没有把“可浏览”改写为“可复制”，没有复制无许可上游源码。
- 本页未加入设备或系统组件开发操作指南。新接口建议尚待主代理选择；无设备环境下只适合纯计算和注入 mock 的离线验证。没有编译或设备验收结果可报告。
- 回滚只需移除本页；忽略缓存可独立处理，本次未执行清理。计划其他条目、代码测试与总体 handoff 由主代理整合。

## 附录：104 个成员自有公开仓库筛选台账

下表由本轮 API 快照与 README 请求结果整理。`README 已取` 仅指取得至少一种标准根 README 并做词典笔关键词筛选；`无标准根 README` 指四个已探测名称都返回 404；`连接未完成` 不等于文件不存在。除前文 5 个固定相关仓库外，其他项目一律不作已完成源码适用性审查的声明。

| 成员/仓库 | fork | API 许可 | README 状态 | 本轮处理 |
|---|---|---|---|---|
| [langningchen/Achieve3000Download](https://github.com/langningchen/Achieve3000Download) | 否 | GPL-3.0 | 连接未完成 | 仅筛选，未确认词典笔接口 |
| [langningchen/AirClassroomDownload](https://github.com/langningchen/AirClassroomDownload) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/aka](https://github.com/langningchen/aka) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/ankiweb-ng](https://github.com/langningchen/ankiweb-ng) | 否 | AGPL-3.0 | 连接未完成 | 仅筛选，未确认词典笔接口 |
| [langningchen/AtCoder](https://github.com/langningchen/AtCoder) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Captcha](https://github.com/langningchen/Captcha) | 否 | 未识别 | 连接未完成 | 仅筛选，未确认词典笔接口 |
| [langningchen/ClassWeb](https://github.com/langningchen/ClassWeb) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [langningchen/clipboard](https://github.com/langningchen/clipboard) | 是 | MIT | 连接未完成 | 仅筛选，未确认词典笔接口 |
| [langningchen/Codeforces](https://github.com/langningchen/Codeforces) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Coding](https://github.com/langningchen/Coding) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Communication](https://github.com/langningchen/Communication) | 否 | 未识别 | 连接未完成 | 仅筛选，未确认词典笔接口 |
| [langningchen/Countdown](https://github.com/langningchen/Countdown) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/cph-ng](https://github.com/langningchen/cph-ng) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/cyez-library-management](https://github.com/langningchen/cyez-library-management) | 是 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/cyezoi-yq](https://github.com/langningchen/cyezoi-yq) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/EnglishReview](https://github.com/langningchen/EnglishReview) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Etiger](https://github.com/langningchen/Etiger) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/FaceAuthTPM](https://github.com/langningchen/FaceAuthTPM) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/FileShare](https://github.com/langningchen/FileShare) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/FitBudsControl](https://github.com/langningchen/FitBudsControl) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Gomoku](https://github.com/langningchen/Gomoku) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/hydro-helper](https://github.com/langningchen/hydro-helper) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/image](https://github.com/langningchen/image) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/innovation](https://github.com/langningchen/innovation) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/langningchen](https://github.com/langningchen/langningchen) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Lib](https://github.com/langningchen/Lib) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Lunar](https://github.com/langningchen/Lunar) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Luogu](https://github.com/langningchen/Luogu) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/luoguCaptcha](https://github.com/langningchen/luoguCaptcha) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/luoguPaintboard](https://github.com/langningchen/luoguPaintboard) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/math](https://github.com/langningchen/math) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/microbin-workers](https://github.com/langningchen/microbin-workers) | 否 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/MicrosoftShowsDownloader](https://github.com/langningchen/MicrosoftShowsDownloader) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/miniapp](https://github.com/langningchen/miniapp) | 否 | GPL-3.0 | README 已取 | 已确认相关，见上文 |
| [langningchen/mpc-lyrics](https://github.com/langningchen/mpc-lyrics) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/MultiRename](https://github.com/langningchen/MultiRename) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/OIBingo](https://github.com/langningchen/OIBingo) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [langningchen/OJ](https://github.com/langningchen/OJ) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/OJTool](https://github.com/langningchen/OJTool) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/oneChina](https://github.com/langningchen/oneChina) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/paper](https://github.com/langningchen/paper) | 否 | GPL-3.0 | README 已取 | 已确认相关，见上文 |
| [langningchen/Picture](https://github.com/langningchen/Picture) | 否 | GPL-3.0 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [langningchen/PowerToys](https://github.com/langningchen/PowerToys) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/project-econ](https://github.com/langningchen/project-econ) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/QianLiaoDownload](https://github.com/langningchen/QianLiaoDownload) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/RecentOIContests](https://github.com/langningchen/RecentOIContests) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/Sandboxie](https://github.com/langningchen/Sandboxie) | 是 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/sandboxie-docs](https://github.com/langningchen/sandboxie-docs) | 是 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/shanghai-textbook](https://github.com/langningchen/shanghai-textbook) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/shanghai-textbook-data](https://github.com/langningchen/shanghai-textbook-data) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/shanghai-textbook-server](https://github.com/langningchen/shanghai-textbook-server) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/USACO](https://github.com/langningchen/USACO) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/UVa](https://github.com/langningchen/UVa) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/XimalayaTextDownload](https://github.com/langningchen/XimalayaTextDownload) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/XMOJ](https://github.com/langningchen/XMOJ) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [langningchen/XMOJ-Client](https://github.com/langningchen/XMOJ-Client) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/XMOJ-Script](https://github.com/langningchen/XMOJ-Script) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/ysr](https://github.com/langningchen/ysr) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/yugu-playback-downloader](https://github.com/langningchen/yugu-playback-downloader) | 否 | AGPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [langningchen/yys](https://github.com/langningchen/yys) | 否 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/1](https://github.com/wyxdlz54188/1) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/android_kernel_oneplus_sm8250](https://github.com/wyxdlz54188/android_kernel_oneplus_sm8250) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/any-proxy](https://github.com/wyxdlz54188/any-proxy) | 是 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/appicon-forge](https://github.com/wyxdlz54188/appicon-forge) | 是 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/baiduwp-php](https://github.com/wyxdlz54188/baiduwp-php) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/buildroot](https://github.com/wyxdlz54188/buildroot) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/butterfly](https://github.com/wyxdlz54188/butterfly) | 否 | Apache-2.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/coruna](https://github.com/wyxdlz54188/coruna) | 是 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/Curios](https://github.com/wyxdlz54188/Curios) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/cy2zfsjqsyzx](https://github.com/wyxdlz54188/cy2zfsjqsyzx) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/Cydia](https://github.com/wyxdlz54188/Cydia) | 是 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/Esginappsrepo](https://github.com/wyxdlz54188/Esginappsrepo) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/Feather](https://github.com/wyxdlz54188/Feather) | 是 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/github-chinese](https://github.com/wyxdlz54188/github-chinese) | 是 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/hackios](https://github.com/wyxdlz54188/hackios) | 否 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/hexopl](https://github.com/wyxdlz54188/hexopl) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/InfinityCore-Android-CVE-2026-98260](https://github.com/wyxdlz54188/InfinityCore-Android-CVE-2026-98260) | 是 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/iptv](https://github.com/wyxdlz54188/iptv) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/iptv-sources](https://github.com/wyxdlz54188/iptv-sources) | 是 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/JsxposedX](https://github.com/wyxdlz54188/JsxposedX) | 是 | GPL-3.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/kdfu_mode_for_iOS8-9](https://github.com/wyxdlz54188/kdfu_mode_for_iOS8-9) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/LibreTV](https://github.com/wyxdlz54188/LibreTV) | 是 | Apache-2.0 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/LoliAPP](https://github.com/wyxdlz54188/LoliAPP) | 是 | 未识别 | README 已取 | 已确认相关，见上文 |
| [wyxdlz54188/MicYou](https://github.com/wyxdlz54188/MicYou) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/mobileterminal](https://github.com/wyxdlz54188/mobileterminal) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/netdisk-fast-download](https://github.com/wyxdlz54188/netdisk-fast-download) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/NewTerm](https://github.com/wyxdlz54188/NewTerm) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/NextTV](https://github.com/wyxdlz54188/NextTV) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/OldTerm](https://github.com/wyxdlz54188/OldTerm) | 否 | 未识别 | 无标准根 README | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/oneplus8tkernel](https://github.com/wyxdlz54188/oneplus8tkernel) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/OpenList-Frontend](https://github.com/wyxdlz54188/OpenList-Frontend) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/paper](https://github.com/wyxdlz54188/paper) | 是 | GPL-3.0 | README 已取 | 已确认相关，见上文 |
| [wyxdlz54188/PaperP](https://github.com/wyxdlz54188/PaperP) | 否 | 未识别 | README 已取 | 已确认相关，见上文 |
| [wyxdlz54188/POSCBBSFILE](https://github.com/wyxdlz54188/POSCBBSFILE) | 否 | GPL-3.0 | 无标准根 README | 资料入口待核 |
| [wyxdlz54188/POSC_qexo](https://github.com/wyxdlz54188/POSC_qexo) | 否 | 未识别 | 无标准根 README | 资料入口待核 |
| [wyxdlz54188/procursus-action](https://github.com/wyxdlz54188/procursus-action) | 是 | 0BSD | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/repo](https://github.com/wyxdlz54188/repo) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/roothiderepo](https://github.com/wyxdlz54188/roothiderepo) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/safari_jailbreak](https://github.com/wyxdlz54188/safari_jailbreak) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/theos](https://github.com/wyxdlz54188/theos) | 是 | NOASSERTION | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/TrollRestore](https://github.com/wyxdlz54188/TrollRestore) | 是 | MIT | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/webjailbreak](https://github.com/wyxdlz54188/webjailbreak) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/wyxdlz](https://github.com/wyxdlz54188/wyxdlz) | 否 | 未识别 | README 已取 | 仅筛选，未确认词典笔接口 |
| [wyxdlz54188/wyxdlz54188.github.io](https://github.com/wyxdlz54188/wyxdlz54188.github.io) | 否 | 未识别 | 无标准根 README | 资料入口待核 |

合计：104 仓，README 已取 88 仓、无标准根 README 11 仓、连接未完成 5 仓；确认直接相关 5 仓。没有 README 的项目和连接失败项目保持为覆盖限制，不计成已证实无关。
