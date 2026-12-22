# 一份页面，两套框架入口

此消费示例用一份 Vue SFC 和纯 JavaScript 业务逻辑，分别进入 Falcon 与 OpenFalcon 构建链。页面只在内存中计数，不访问存储、网络、native 模块或设备，不导入 dictpen-lib 的运行时模块。

## 源码结构

| 文件 | 职责 |
|---|---|
| [src/counter.js](src/counter.js) | 两套框架共享的 0–99 计数规则；没有宿主依赖 |
| [src/pages/index.vue](src/pages/index.vue) | 两套框架引用同一份 Vue 选项对象、模板和样式；左右菜单使用 vw/vh 与弹性布局 |
| [src/app.js](src/app.js)、[src/app.json](src/app.json) | Falcon 的 `$falcon.App` 入口及 index 页面注册 |
| [src/openfalcon.js](src/openfalcon.js) | OpenFalcon 的 `defineApp` 入口，加载同一张 index 页面 |
| [package.json](package.json) | 共同的 appid、版本和 Falcon 编译依赖 |
| [manifest.openfalcon.json](manifest.openfalcon.json) | OpenFalcon 的入口、逻辑设计高度与空权限声明 |
| [dictpen-lib.example.json](dictpen-lib.example.json) | 七目标配置；共同导出 core/http，原厂追加 storage，另一框架追加 openfalcon。仅开放导入，不自动调用 |

`build.inputs` 只有页面、计数逻辑和 tsconfig。Falcon 的 `extraInputs` 选择 `src/app.js` 与 `src/app.json`，OpenFalcon 则选择 `src/openfalcon.js` 与清单。构建器只修改暂存清单。OpenFalcon 的 `codeSplitting: true` 配合动态 `import()` 生成独立页面分块；原厂继续按原有方式注册页面。

## 准备本地工具

从 SDK 仓库根目录进入本示例。SDK CLI 必须已可用；主进程使用 Node.js >=22.13，Falcon 编译器单独使用 Node.js 18。

```sh
cd examples/multi-framework
pnpm install
cp dictpen-lib.example.json dictpen-lib.json
```

`dictpen-lib.json` 是本地工作配置，已被忽略；仓库保留的是手写的 `dictpen-lib.example.json`。Windows PowerShell 可用 `Copy-Item dictpen-lib.example.json dictpen-lib.json` 完成同一复制步骤。

将两个 OpenFalcon 目标的 `toolchain` 都替换为本机已构建的 OpenFalcon-SDK checkout 路径。示例锁定 `81c03be288479e7af3b9f4fa3b7deb4f5656c11b`，且需包含 plugin、SDK 与 verifier。准备步骤见 [多框架构建说明](../../docs/multi-framework-build.md)。

将 `modern.toolchain` 替换为已装开发依赖的 `penosext/aiot-vue-cli` 干净 Git 工作树，锁定示例所列提交。没有准备此工具时，可从本地配置移除 `modern` 或用 `--target` 单选其他项。沿用原四目标时保留表格前四行。

## 同一条命令构建七个目标

```sh
pnpm exec dictpen-lib build . --all --node /absolute/path/to/node18
```

旧版 Falcon 的 `aiot-vue-cli` 固定为 `1.0.32`，默认从本示例依赖解析；已有离线安装时也可按 SDK CLI 的 `--falcon-cli` 参数指定路径。`--node` 只选择旧版 Falcon 的 Node 18；GitHub 版 Falcon 和 OpenFalcon 使用 SDK 当前 Node。

| target ID | framework | arch | 编译选项 |
|---|---|---|---|
| arm-falcon | falcon | arm | QuickJS 20200705、bigNum=false |
| arm64-falcon | falcon | aarch64 | QuickJS 20200705、bigNum=false |
| arm64-openfalcon | openfalcon | aarch64 | 锁定本地工具链、openSource=false、minApiLevel=1 |
| arm-openfalcon-source | openfalcon | arm | 锁定本地工具链、openSource=true、minApiLevel=1 |
| modern | falcon | aarch64 | GitHub 版 CLI、开启 TypeScript 支持；本示例业务仍为 JS |
| a6p-falcon | falcon | arm | 旧版 CLI；要求 `storage/a6p/index.js` |
| x7p-falcon | falcon | aarch64 | 旧版 CLI；要求 `core/x7p/index.js` |

以上是架构与框架组合示例，**不是机型兼容表**。OpenFalcon 两目标分别选用 280 和 254 的逻辑设计高度；省略目标 `designHeight` 时保留源清单的 240。三者都是应用设计值，不是硬件探测结果；共享布局使用 vw/vh。核对两包回执的 `tools.designHeight` 和各自包内清单，源清单应保持不变。

示例按表中顺序使用 `8000000000000960` 至 `8000000000000966`，版本为 `1.0.0`。这些仅是离线测试身份；实际发布前改用自有 AppID。若需共享 package 身份，移除各目标的 `appid`。示例不安装、不部署，原厂提示 stub 不代表业务已在原厂运行。

## 产物与验收边界

构建成功后，每个目标单独发布 `dist/device/<target>/<appid>.1_0_0.amr` 及 JSON 回执，中间 staging 位于 `build/`。这些路径和 node_modules 均在本示例的忽略规则中；源码目录不保存编译产物。

一次 `--all` 会依次处理七项；某项失败时仍检查后续项，最终汇总失败。查看本轮日志与回执，不把以前留下的包当作本轮成功。核对 `inputsSha256` 相同，`jsEntries` 对应所需入口，包的 `sha256` 与实际字节匹配。

计数逻辑检查、两套真实编译器出包、AMR 结构验证与设备显示/点击属于不同验收层。本示例只交付源码和配置，具体编译结果由执行者另行记录；没有设备安装或真机支持结论。

见[主线验收与交接](../../docs/handoff-main.md)及[构建器契约](../../docs/openfalcon-build-contract.md)。
