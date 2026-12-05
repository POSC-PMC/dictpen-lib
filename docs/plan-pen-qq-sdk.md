# SDK 统一构建与 Pen-qq 迁移计划

日期：2026-12-05。方案已获用户确认；本文件同时作为实施顺序和提交前审查单。

## 目标与边界

- 新增 `dictpen-lib build [project] --target <id>` / `--all`，由 SDK 调用本地 Falcon 工具完成编译和 AMR 打包。
- Pen-qq 移除旧 SDK 依赖，保留业务、历史格式、SQLite、账号隔离、内置键盘和原生文件功能。
- 以仓库正式登记目标建立独立构建配置；ABI、QuickJS、原生模块逐项核实，不把相同 AMR 改名冒充机型支持。只有预览或占位实现的配置不作为完整支持。
- 在指定 X7p 验证实际候选包；其它目标不宣称实机通过。实机安装须先确认隔离身份、备份及回滚。后续用户明确允许覆盖安装生产包并进行真实运行测试；生产更新仍须先备份、验证回滚，不卸载，不发送真实测试消息。
- SDK 创建面向 main 的 PR；Pen-qq、必要的 PM 修复直接提交，不创建 PR。默认分支先建任务分支。不额外推送其它仓库的默认分支。

## 文件与接口

| 单元 | 文件 | 职责 |
|---|---|---|
| 统一编译 | `cli/index.ts`、`cli/build.ts`、Falcon worker/打包模块 | 校验配置、本地工具、独立 staging、编译、校验、原子发布 |
| 生命周期 | `features/core/universal/falcon-app.ts` | `createFalconApp({falcon, Vue, runtime, setViewPort})` 返回宿主 App 类；不隐式读全局 |
| 权限 | `features/pm/universal/permissions.ts` | 查询、准确拒绝、服务状态；不替代实际强制和操作结果 |
| 应用接入 | Pen-qq 的 package/config、scripts、runtime 适配 | 委托 SDK；保留业务与必要 Falcon 兼容补丁 |
| PM 协议 | PM 的 HTTP 实现、协议文档及回归 | JSON 转义和响应边界；保留调用方身份安全边界 |

消费项目 `dictpen-lib.json` 保留 `features`，新增 `build.targets`（目标配置）、`build.adapter`（本地模块）、`build.inputs`（显式 staging 输入）。

应用适配模块导出 `prepare({project, root, target, profile})`，向独立 `root/libs` 准备原生输入；可导出 `validate(context)` 校验业务约束。SDK 负责通用编译、manifest/cert、库一致性和 ZIP。工具可由 `--node`、`--falcon-cli` 或对应环境变量指定；不隐式下载、不上传/遥测。

## 实施顺序

### 1. 基线与目标

- [x] 阅读经验库、Cloudpan、miniapp；冲突优先级 Cloudpan > miniapp > 上级 SDK。
- [x] 确认新增统一命令、逐目标独立包、X7p 实测及跨仓提交范围。
- [x] 核验工作树；创建 Pen-qq/PM 任务分支；在 SDK 忽略目录备份既有 tracked 差异。
- [x] 记录各仓基线测试，不掩盖既有失败或跳过。
- [x] 建立正式目标矩阵，记录型号证据、ABI/libc、QuickJS、模块和 PM 后端；不足项标为阻塞并确认处理，不默默缩减范围。

### 2. 测试驱动实现

- [x] CLI 回归先失败：项目 cwd/空格路径、缺工具/配置、逐目标隔离、失败退出码、失败保旧包、完整性校验。
- [x] 实现配置和工具预检、忽略目录独立 staging、按目标原生输入、Falcon → qjsc → manifest → 校验 → AMR 原子发布。
- [x] 生命周期回归先失败：导航参数、root show/hide/unload、finally release、监听和定时器清理。
- [x] 迁移 Pen-qq 入口、依赖与 ESM exports 解析；保留 native aliases 和 Web 转译；原生 penws 从源码逐目标编译。
- [x] PM 回归先失败：无 BigInt 高位掩码、deny > ask > allow、403、服务不可达、异常响应、旧服务缺失状态字段。
- [x] 对齐 PM 实际协议；服务可达不等于 enforcing，未知状态不冒充授权；拒绝不重连刷屏、不扩大文件范围。
- [x] PM 审计路径包含引号/反斜线等时的 JSON 回归先失败，再修复转义与截断问题。

### 3. 验证与交付

- [x] SDK：typecheck、完整测试、CLI/生命周期/权限回归。
- [x] Pen-qq：业务测试、类型检查、Web 构建和全部已配置目标构建。
- [x] 逐包检查 ZIP 根、appid/version、cert、ELF 架构、模块清单及原生来源，记录 SHA-256 和源码/工具版本。
- [x] X7p 串行验证：安装前确认；包哈希、配置/历史保留及正式启动由日志/映射/数据哈希验证。隔离界面和键盘由用户实物确认，正式权限提示随后获确认；截图通道噪点/失败不作像素证据，不扩大为逐条人工历史核对。四个测试应用经明确授权先备份再清理，回滚证据保留。
- [x] 完成 handoff，列出各目标已验证层级、失败/跳过/阻塞、回滚、设备操作和残留。
- [x] fetch 并核对最新 main 与完整分支差异，按文件审查后提交；SDK 功能提交已推送并更新面向 main 的 PR #3，不自动合并、不强推。用户确认与清理记录的最终文档修订随本条后续同步。

## 提交前审查单

- [x] 保留既有工作，没有 reset/clean、无关重构或未经审查的整仓 add。
- [x] 无构建产物、预编译库、源码可生成的重复实现、私有数据、凭据或禁止的指南进入提交。
- [x] 编译、报告、临时文件仅进入经 Git ignore 核验的目录。
- [x] 目标不混库、不按名字推测兼容；工具与缺失能力有明确诊断。
- [x] 界面改动使用 vw/vh、左右分区和图片图标；不依赖 emoji，不启用有风险的系统键盘。
- [x] 不新增高频磁盘探测或默认持久化日志。
- [x] PM HTTP 拒绝保持真实，不放宽授权；离线通过不伪称设备通过。
- [x] 每个改动仓库有 handoff，提交与实际证据一致。
