# SDK 统一构建与 Pen-qq 接入交接

日期：2026-12-05。

## 已交付的源码能力

- `dictpen-lib build [project] --target <id> / --all`：本地 Node/Falcon 预检、显式输入 staging、逐目标原生源码构建、Falcon 下层编译步骤、qjsc、manifest/cert 校验及 AMR 发布。
- 构建直接使用下层步骤，不调用 Falcon CLI 的活动/激活上报入口，不隐式下载工具或安装到设备。
- App 通过 `createFalconApp({falcon, runtime, Vue?})` 注入宿主；实际页面的 `beforeVueInstantiate(hostVue)` 优先使用框架提供的 Vue，保留页面参数、show/hide/unload 及资源释放。
- PM 支持 `state()` 的未知字段、旧服务兼容、无 BigInt 的 64 位掩码及默认策略；HTTP 403 保持真实拒绝，客户端不能自行授予权限。
- 原生 HTTP `{status, body}` 与桥接 `{statusCode, data}` 均支持；状态字段冲突先报完整性错误，不按型号猜测。
- 存储摘要与读取类型契约回到唯一 `.ts` 源中，声明由编译生成；类型测试改走实际 TypeScript CLI，不再因 TypeScript 7 API 差异跳过。

## 本次确认并修复的问题

1. 纯 JS 功能 `generate` 错误要求原生目标；`configure` 会覆盖消费项目 build 配置。
2. 老 Rollup/Webpack 无法通过 `require.resolve` 找到新 ESM 包的 feature 路径；补充 default 导出条件用于解析，不宣称 Node 18 支持 CJS require 执行 ESM。
3. 旧 `createApp` 的生命周期不能由普通 `createPenSDK` 自动替代；静态导入另一份 Vue 会导致 qjsc 缺模块及构造器不一致，已改为逐页宿主钩子。
4. 只检查父目录探针不足以证明目标产物被忽略；现在校验实际输出和发布临时文件。
5. 未校验 feature 注册集合可把 `clean` 等管理目标送入 Make；现在前置拒绝。
6. 发布报告写入失败时旧 AMR 会先被替换；现在预写并验证报告，把 AMR 替换作为最后提交点，失败恢复报告。
7. 版本化 `.so.*` 或无扩展名 ELF 绕过架构检查；现检查 ELF 及 ARMHF 的 EABI5/VFP 调用约定。
8. Falcon worker 未落实 Node 18；当前在 staging 前明确拒绝错误运行时。
9. SDK 测试仍期待 HTTP 申请成功，而实际服务拒绝可信身份缺失的请求；已对齐拒绝及回显校验。
10. PM `/caps` 原始零位掩码与兼容模式 `/check` 的默认 allow 不一致；新增服务自报 `default_state`，旧服务缺字段时保持 `defaultState=null` 并保守展开。
11. X7p 实机显示“服务不可用”，实际服务与原生 HTTP 均正常。原始响应只有 `body/headers/status`、`status=200`，SDK 却读取 `statusCode`；已通过原生格式回归和实机隔离探针闭环修复。

## 验证证据

- 最终 `corepack pnpm test`：**188/188 通过，0 失败，0 跳过**；测试需要显式 `PENSDK_NODE18` 指向本地 Node 18。
- `pnpm typecheck` 及 TypeScript 7 CLI 类型契约通过。
- 原生格式新增 12 项先 RED，再修复 GREEN；旧桥接及全部原有回归保留。
- `cvi` 与 `x3s-chn-std` 的 SDK 最小原生模块已使用全新对象目录从锁定 QuickJS 源码构建，不把旧缓存返回 0 当重新编译。首次链接因临时目录不可用失败，设置有效 TMP/TEMP/TMPDIR 后完成。
- X7p 原生响应探针确认 `state/request` 均存在且 request 在原型上；修复后实际解析出 `proto=1`、缺失后端/身份字段为 null、`enforcing=null`。没有修改设备上的 PM 服务或策略。
- 隔离应用的主界面和内置键盘由用户实物确认。设备 `capture` 返回噪点、`captureFB` 失败，未把这些图像或命令返回 0 当作自动视觉验收。

本地日志、临时探针、包及校验输出均在被忽略的 `build/`、`dist/` 或消费项目忽略目录。Pen-qq 已生成五个正式独立包，X7p 正式包 SHA-256 为 `63d0181b51562f20a321484f2b57386aa2627d9bf0654242dfc1171bb24c1256`；覆盖安装前有约 614MB PC/设备一致备份，安装后启动前配置和历史数据库哈希均未变化。正式启动日志确认原生映射、SQLite 历史复用和已有会话恢复。正式权限提示随后由用户确认是“服务可达，强制状态未知”；不扩大为逐条人工历史核对。四个本轮测试应用在用户明确授权后已先备份再卸载，正式应用和完整回滚证据保留，其余临时文件残留见应用交接。其它目标仅完成离线包检查，不借 X7p 结果宣称其固件实测。

## 复现

```sh
corepack pnpm install
# QuickJS gitlink 固定到 2020-07-05 release
git submodule update --init --recursive
corepack pnpm exec tsc
corepack pnpm typecheck
PENSDK_NODE18=/path/to/node18 corepack pnpm test
```

消费项目准备配置与原生开发材料后：

```sh
dictpen-lib build . --all --node /path/to/node18 \
  --falcon-cli /path/to/aiot-vue-cli/src/cli.js
```

原生模块需要本地 Make、Zig 或显式 `CROSS_CXX`。Windows/MSYS 下应给编译进程有效的临时/缓存目录，均指向忽略的 `build/`，不能将个人绝对路径写进公共配置。

## 安全及提交边界

- 所有功能只有一份实现源，JS/声明/二进制和包不提交；手写的原生模块声明契约不是生成副本。
- SDK 没有 Pen-qq appid、OneBot、历史或图片缓存业务特判；应用专用逻辑留在消费项目 adapter。
- 权限查询仅是辅助，服务可达或策略 allow 不证明实际操作成功，也不证明所有调用已受保护。
- 原有工作先备份并逐项审查；配套 Pen-qq 功能本地提交为 `cf88e2d`，确认/清理交接追加 `dab560a`；PM 用户态本地提交为 `2df9de0`，未捎带其未验收的内核/runtime 候选。
- SDK 功能提交 `9dbc0ba` 已推送 `feat/pm-capabilities`，面向 main 的 PR #3 已更新；不自动合并、不强推。其它仓库按用户要求只直接提交。用户确认与授权清理的文档另作追加，不改已验证应用源码。
