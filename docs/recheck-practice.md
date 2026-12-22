# 工程实践与入门资料复核 · 2026-12-22

**新版 Falcon checkout 与 TypeScript 开关已经落地，不是待开发项。** 旧版工具链仍需 Node 18。文档中的设备表、原生模块和媒体服务是来源工程的经验，并非所有 SDK 目标的默认能力。

## 计划、审查单与来源

- [x] 只读离线 `pages.json`，排除 `/app/`、`/debug/`、`/opensource/`、`/jsapi/`、`/system_env_compile/`、`/pstore/` 六个前缀。126 项中剩 41 项；`/cdn-cgi/l/email-protection` 是空对象，不计入正文。保留嵌套的 `/practice/jsapi/`。
- [x] 按路由分组逐页阅读正文，按 Python `len(body)` 复计 **40 页、77,578 字符**。快照文件 SHA-256：`a56bc93408cbc8a0f34334310b274b0bc58b5a4cffa1b3d62aba87f6a2eec746`。各页 `sha` 均与 `body` 的 UTF-8 直接散列不同，不据此认定正文变更。
- [x] 对照当前 SDK 源码及测试定义，区分已实现、应用职责和目标固件待验。验收为路由不重不漏、数字可复算、结论可回查。无指定硬件 profile，仅新增本页。

## 入口、FAQ 与快速开始 · 15 页 / 17,220 字符

| 路由 | 判断 |
|---|---|
| `/`、`/aboutfile`、`/intro`、`/support` | 框架介绍与工程示例来源不同。优先使用宿主提供的私有数据目录；演示环境、站点建设及支持信息不构成固件接口证据。 |
| `/show`、`/demo` | WASM 预览依赖浏览器跨源隔离。预览白屏先区分资源与共享内存问题；预览成功也不证明真机字节码、触控和实际显示。 |
| `/quick/simple`、`/quick/env`、`/quick/vscode`、`/faq/env` | 编辑器与模拟器是开发辅助。新版 GitHub CLI 的 Node 22+ 要求不追溯到旧编译器；SDK 按目标选链，不以全局安装结果覆盖配置。 |
| `/faq/alias`、`/quick/cli` | 编译时模块别名不同于运行时原生注册。设备 CLI 的安装、按页启动、调试及服务能力各有前提，不是主机构建的验收结果。 |
| `/must-read`、`/quick/commandline`、`/quick/addts` | 必读页称 AppID 12 位，命令行页常见 16 位。SDK 的 `profile.appid` 校验为 10–20 位数字字符串，只是输入范围，非设备分配规则。页面注册、入口、版本、包内库都要检查。插件补丁与 AMR 分开；TS 编译开关不改变设备运行时。 |

## 工程实践主线 · 8 页 / 20,427 字符

| 路由 | 与 SDK 对照 |
|---|---|
| `/practice/`、`/practice/tutorial` | 示例原生包名是占位符。设备标识保留未知值，产品映射与功能探测分开；折叠状态、容量图形归应用层。容量未知或总量为零时不计算百分比。 |
| `/practice/aiot-vue-cli`、`/practice/build` | 新版配置用本地 `toolchain`、40 位小写十六进制 `toolchainRevision` 与可选布尔 `typescript`。指定任一项即要求前两项齐备，字符串 `false` 无效。当前 Node ≥22、仓库根目录、HEAD 匹配且工作树干净才进入新版链路；全省略仍走旧 Node 18。源码见 [目标校验与选链](../cli/build.ts#L110-L184)。 |
| `/practice/dev-standards`、`/practice/multi-device` | 按目标隔离工作区与输出，不能靠找到的第一个编译器。来源 29 台样本按 8/4/2/15 分组：ARMv7 uClibc、两套 ARMv7 glibc、AArch64 glibc。同位宽也要核设备库、加载器及符号版本。样本数量不是 SDK 的支持机型数；OpenFalcon 不复用 Falcon native 目标。 |
| `/practice/feature-checklist`、`/practice/i18n` | 模块导出、类型、页面注册、语言键与失败路径要一起检查。独立页面 bundle 的模块变量不保证跨页共享；共享语言需同上下文、幂等恢复、订阅与退订。存稳定键，渲染时翻译；核对键集合和占位符，而非只比数量。 |

**构建差异。** [Falcon worker](../cli/falcon-build.ts#L14-L32) 直接调用构建步骤，不照抄 CLI 参数串。仅新版传递 `ts`，默认 `false`；`minify`、`mock` 均关闭，随后执行 qjsc、manifest、可选校验及打包，记录工具版本和新版修订、TS 状态。快速开始的 TS 页列举 Vue 3 工程依赖，实践 CLI 页另要求工具侧 Vue 2.6.12 对齐；两处处于不同依赖层，不能由 `typescript: true` 推断 Vue 3 运行时可用。[测试定义](../test/framework-build.test.mjs#L343-L365) 用编译器替身检查 TS 透传、错误修订、缺修订和错误类型，不等于真实上游 SFC 构建验收。

## 组件 · 4 页 / 5,479 字符

- `/practice/components/`、`/practice/components/pill-switch`：父级持有业务状态，开关仅请求变更。忙时禁用，成功后提交；失败或退出后保持原状态。
- `/practice/components/feedback`、`/practice/components/line-chart`：反馈依赖已挂载实例，遮罩异常也要收回。图表由父级传尺寸，空序列清空、单点单独画、长序列降采样。属于页面策略，不将组件或 DOM 测量设为 SDK 前置条件。

## 布局与状态 · 3 页 / 7,341 字符

- `/practice/ui/adaptive`：组件页的按宽缩放在矮屏可能裁切。[createViewport](../features/core/universal/core.ts#L14-L42) 取宽高比例较小值，传布局尺寸而非帧缓冲像素。示例设计稿、缩放限幅及浏览器 DPR 不写成跨机型常量。
- `/practice/ui/floating-dock`：按滚动方向和阈值切换状态；动画期间屏蔽点击，拖动结束不算轻触。退出时通过 [页面作用域](../features/core/universal/core.ts#L43) 释放监听和定时器，异步等待也需结算。
- `/practice/ui/persistence`：区分页面瞬态、同上下文共享态与持久设置。一次读入少量设置，聚合高频变更；旧数据迁移保证可重入。SDK 私有卷串行提交不等于物理文件掉电保护。

## 原生扩展示例 · 4 页 / 6,664 字符

- `/practice/jsapi/`、`/practice/jsapi/wifi`：示例同步状态码和异步异常分别处理；让出事件循环不能消除单次阻塞。指令被接受不代表状态已经变更，迟到结果按请求代次丢弃。无线管理不是 SDK 通用传输接口。
- `/practice/jsapi/filesystem`：用户导出目录与应用私有卷是两种权限边界。来源示例还有直接写入回退和跨卷部分完成，故不承诺全程原子。[createData](../features/storage/universal/data.ts#L172-L212) 按存储对象串行读改写、检查配额，提交逻辑卷镜像，不等于任意物理路径访问。
- `/practice/jsapi/database`：示例单连接、无参数绑定，不能套用到 SDK。[受限数据库](../features/storage/universal/data.ts#L306-L330) 区分显式内存能力和私有库端口，使用占位条件、预处理语句和操作队列；不向页面开放任意文件路径或沿用字符串拼接。

## 系统媒体 · 6 页 / 20,447 字符

| 路由 | 采用点与边界 |
|---|---|
| `/practice/system-media/`、`/practice/system-media/foreground` | [sp1 编解码](../features/media/universal/system-media-key.ts#L11-L63) 已处理分隔符、文本、队列下标和 SDK 自定 4096 字符预算。下标不是毫秒进度。成功解码不证明所有权；控制前需核来源和会话，异步回来再验。断开前台代理不等于停止系统播放。 |
| `/practice/system-media/provider`、`/practice/system-media/lyrics` | Provider 独立上下文注入依赖，不能借用页面闭包。队列限长、首曲复用、超时只回复一次；切歌让旧请求失效。字幕依播放锚点更新，暂停冻结、间奏清空、合并密集更新，销毁撤定时器。示例阈值不是固件保证。 |
| `/practice/system-media/navigation`、`/practice/system-media/verify` | 同轮意图最多导航一次；校验后及查询顶层页面后均需复核身份、代次和存活状态。用假代理、Provider 基类和可控时钟覆盖重复点击、旧回包、归属变化和销毁。服务回包形状、面板信号、包内入口加载、实际卡片与播放仍需按固件验证。 |

## Handoff

`tree-cf8898f6570fe887 / practice`：仅新增本页，撤销本页即可回滚。已核离线路由、字符数与源码位置；未联网、未运行示例或构建测试、未操作设备、未提交。建议下一步以固定修订的实际 TS 页面验证编译、包内入口和目标加载，分别保留证据；媒体相关只将身份协议记为本次对照确认的 SDK 能力，不将示例整条链路记为已实现。
