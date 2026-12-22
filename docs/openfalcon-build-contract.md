# OpenFalcon 多框架构建契约

核对日期：2026-12-20。上游固定为 [POSC-PMC/OpenFalcon-SDK `b6b0ad5685118c0dea333ae84838b1dfd78d01ea`](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/b6b0ad5685118c0dea333ae84838b1dfd78d01ea)，根 MIT；本地原有同修订 checkout 工作树核对为空，本轮仅在已忽略的独立工具目录准备依赖与构建，不改原 checkout。本文记录实际源码契约、最小接入方案和工具验证，不将 runtime adapter 当作多框架构建已经完成。

## 核心结论

一套业务源码应由构建矩阵显式选择 `framework + target`，分别运行原厂 Falcon 与 OpenFalcon 的真实编译/校验链。框架差异包括 Node 版本、应用入口、manifest、JS 字节码、打包校验；不仅是注入 runtime/storage。

推荐 OpenFalcon worker 从**固定且已构建的本地 OpenFalcon-SDK checkout** 导入 Vite `build` 和 plugin 的公开函数；先 `emitAmr:false` 编译，再完成目标资源/native 检查，最后调用上游 `packDirectoryToAmr` 和固定版本 verifier。不自己拼 AMR，不把原厂 `.falcon_` 校验器误用到 OpenFalcon 目录。

## 可直接引用的调用接口

| 接口 | 已核对源码与签名 | 调用边界 |
|---|---|---|
| Vite plugin | [index.ts:82](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/index.ts#L82)、[index.ts:125](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/index.ts#L125)：`openfalcon(options?: OpenFalconPluginOptions): Plugin`，同时有 default export | options 为 `entry?`、`manifestPath?`、`emitAmr?`、`minApiLevel?`、`icons?`、`openSource?`。没有 arch、libc、BigNum 或任意 QuickJS 日期选项 |
| 字节码编译 | [compile-bc-v5.ts:91](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/compile-bc-v5.ts#L91)：`compileQuickJsBc5Module(moduleName, scriptSource, {stripDebug?}): Promise<Buffer>` | 编译器固定 QuickJS 2025-09-13 / BC5，默认 stripDebug；返回首字节检查为 0x05。真实 worker 优先让 plugin 调用，不自行重复编译同一 bundle |
| 打包器 | [pack-amr.ts:45](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/pack-amr.ts#L45)：`packDirectoryToAmr(sourceDir, outAmrPath): {fileCount,byteSize}`；由 plugin [index.ts:20](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/index.ts#L20) 公开导出 | 同步，Node 内置 zlib，生成标准 ZIP `.amr`；排除输出自身和所有 `.amr` 路径，路径用 `/`，排序，固定时间，`.so` 写可执行模式。不是 cert 生成器或 native ABI 检查器 |
| 离线 verifier | [verify-amr.ts:119](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/cli/src/verify-amr.ts#L119)：`verifyAmr(amrPath): VerifyAmrResult` | 固定 checkout 的 `packages/cli/dist/verify-amr.js` 可直接导入；返回 ok/errors/warnings、appid/version、sha256、文件计数、ELF 分类。不经过 CLI 主入口 |
| SFC 编译 | [sfc.ts:157](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/sfc.ts#L157)：`compileOpenFalconSfc(source, filename): {code,warnings}` | plugin 已调用；支持 Vue 2 模板与脚本转换、受限类样式，不是浏览器 DOM/CSS 编译器 |

上游 CLI 的 [build 分支](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/cli/src/index.ts#L308) 最终也是 `viteBuild({root:cwd})`，但 `--open-source/--closed-source` 会先写入调用目录的 manifest。主模块 [末尾](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/cli/src/index.ts#L710) 无条件 `runCli()`；**不能把 cli/dist/index.js 当无副作用库导入**。上游 build 不接受 `--profile` 编译架构参数，profile 主要供 dev/simulator；不能虚构 CLI 参数来实现矩阵。

程序化调用的最小结构如下，路径由固定工具配置解析，所有输出都在隔离 staging；这是接入接口示意，不是用未执行代码冒充矩阵验收：

```ts
const { build: viteBuild } = await import(lockedViteModuleUrl)
const { openfalcon, packDirectoryToAmr } = await import(lockedPluginModuleUrl)
const { verifyAmr } = await import(lockedVerifierModuleUrl)
await viteBuild({
  configFile: false,
  root: stageRoot,
  publicDir: false,
  plugins: [openfalcon({
    entry: stagedEntry,
    manifestPath: 'manifest.json',
    emitAmr: false,
    minApiLevel: 1,
    openSource: sourceMode
  })],
  resolve: {alias: explicitAliases},
  build: {outDir: outputRoot}
})
// 此处由 SDK 检查并复制当前 framework/target 已明确选择的 native/资源。
packDirectoryToAmr(outputRoot, outputAmr)
const result = verifyAmr(outputAmr)
if (!result.ok) throw new Error('OpenFalcon artifact verification failed')
```

必须显式指定 `openSource`，避免上游 [源码策略](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/source-policy.ts#L66) 在 TTY 询问并回写 manifest，或在非 TTY 默认为 BC5。dev/watch 模式会强制保留源码；发布 worker 不设置 `OPENFALCON_DEV=1`、不启用 watch。

## Node、依赖与工具固定

- 上游根 [package.json](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/package.json#L7) 声明 `pnpm@11.28.2`、Node `>=20.0.0`；CLI doctor 也检查 Node ≥20。本轮工具验证使用现有 Node 24.18.1，不借用原厂 worker 的 Node 18。
- 上游已有 [pnpm-lock.yaml](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/pnpm-lock.yaml#L9)：锁定 TypeScript 5.9.3、Vite 6.4.6、vue-template-compiler 2.7.16、Material Symbols 1.2.102、Resvg 2.6.2。安装必须使用 frozen lock；不能仅靠 `^0.1.0` 或浮动 main 声称固定编译器。
- [plugin package](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/package.json#L18) 的依赖包含 workspace types、Vue compiler、图标 JSON 和主机 Resvg；Vite 是 peer。`sfc.ts` 还导入 TypeScript，根 devDependency 提供它。仅拷 plugin/dist 到无依赖目录并不能运行。
- plugin build 是 `tsc -p tsconfig.json` 后将 `wasm/qjs-bc5.wasm` 复制进 dist；该 794,833 字节文件存在于固定 tree。它是构建期编译器，不是设备固件。本轮从原有本地固定 checkout 克隆取得，没有下载固件、ARM sysroot 或交叉编译器。
- 如果要重建 WASM，[build-wasm.sh](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/wasm/build-wasm.sh#L5) 需要 clang wasm32 和相对 `openfalcon/third_party/quickjs` 的源码；SDK 单独 clone 并不自动带齐此目录。使用已固定的仓内 compiler 与“从 C 源码重建 compiler”是两种不同验收层级。
- 本轮匿名查询官方 npm registry：`@openfalcon/vite-plugin`、`@openfalcon/cli` 返回 404；Vite、TypeScript、vue-template-compiler、Resvg、图标数据包元数据返回 200。因此方案必须允许指定本地固定 workspace，而不是假定这两个上游包已发布。元数据 200 不等于全部平台 tarball 已下载安装成功，实际安装结果另记。

精确模块路径建议：从工具链 root 的 `node_modules/vite/package.json` 定位 Vite `dist/node/index.js`；plugin 为 `packages/vite-plugin/dist/index.js`；verifier 为 `packages/cli/dist/verify-amr.js`。记录 Git HEAD、工作树状态、锁文件 SHA-256、Node/Vite/plugin 版本及 compiler WASM SHA-256；只检查 package 版本 `0.1.0` 不足以辨认修订。

## manifest 与 AMR 内容

最小可维护的 QuickJS manifest：

```json
{
  "appName": "Shared business app",
  "appid": "1234567890123456",
  "version": "1.0.0",
  "icon": "",
  "openfalcon": {
    "runtime": "quickjs",
    "minApiLevel": 1,
    "designHeight": 240,
    "openSource": true
  }
}
```

[AppManifest 声明](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/types/src/index.ts#L117) 要求 appName/appid/version，icon 可选；appid 为 string。官方模板使用 `org.openpen.starter`，上游 verifier 仅要求非空。为同一业务跨原厂/OpenFalcon，现阶段继续使用项目原有数字 appid 最简单；如允许字母 appid，必须放在 framework 专属规则中，不能破坏原厂 ID 约束。App meta 的 version 与 manifest canonical version 需从同一来源生成。

plugin [合并 manifest](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/index.ts#L258) 保留原字段，默认 designHeight=240，强制 entry=`of_app/app.js`，minApiLevel 取 option 与原 manifest 的较大值。不会自动写 cert 或从 package.json 提取 appid/version，也没有写入 arch、libc、QuickJS 日期、BigNum/native ABI 字段。

```text
manifest.json
app.js                    # 原厂提示页 ES5 stub，非业务 bundle
index.js                  # 原厂提示页入口 stub
app.js.bin                # BC1 / 0x01 提示页
index.js.bin              # BC1 / 0x01 提示页
of_app/app.js             # openSource=true 的真实业务 bundle
# 或 of_app/app.js.bin    # openSource=false 的 BC5 / 0x05 业务 bundle
assets/...                # 可选资源与提取的图标
<icon path>               # manifest 指定的可选图标
```

来源：[Vite 输出配置](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/index.ts#L200)、[源码/字节码分支和 stub](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/vite-plugin/src/index.ts#L313)。BC1 提示页使用固定 BigNum tag 布局，只用于显示安装/更新提示，不代表业务已经在原厂宿主运行。BC5 模式仍保留根提示页的可读 JS；“移除源码”只针对 of_app 的业务 JS。

plugin 显式复制的目录是 `assets/` 和 icon，不会自动复制任意根 `libs/`。不要把 staging 根递归直接 pack，以免把 package.json、源码或构建上下文一起打入；只 pack 明确的 outputRoot。通用 worker 如要支持 native，应 `emitAmr:false` 后按显式清单复制，并保留现有 ELF/ABI/字节一致性检查。上游 native-game 使用 [独立 runtime manifest](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/templates/starter-native-game/manifest.json) 与 `of_game/bin/game_arm64|game_arm32|game_x64`，属于另一种构建协议，不应冒充普通 QuickJS plugin 的 arch 参数。

[verifyAmr](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/cli/src/verify-amr.ts#L177) 校验 manifest、QuickJS entry、BC5/BC1 前缀和路径安全，缺 stub 可能只是 warning。其 [ELF 检查](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/cli/src/verify-amr.ts#L97) 仅魔数和 e_machine 分类；不保证目标 arch 匹配、端序、ARM hard-float、libc/符号版本或 native QuickJS ABI。不能削弱本地原有校验来迁就这个 verifier，也不能据 offline ok 签署设备运行成功。

## 一套业务源码与最小矩阵适配

业务页面/状态/服务放共享目录，框架专属内容限于引导入口、manifest 和平台 adapter。OpenFalcon 官方 [入口模板](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/templates/starter-strip-app/src/app.ts) 为：

```ts
import { defineApp } from '@openfalcon/sdk'
import IndexPage from './shared/index.vue'
export default defineApp({
  name: appName,
  version: appVersion,
  pages: {index: async () => IndexPage}
})
```

[defineApp](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/app.ts#L20) 返回宿主 App 子类并设置 `$falcon.__AppClazz`/`__loadModuleDefault`；不是浏览器 createApp。它可以包装共享 Vue 页面，但不会自动理解原厂项目独有的所有 app.json/Page glue。

Vite aliases 应为受控、明确匹配的清单：

| 导入 | 解析目标 |
|---|---|
| 精确 `@openfalcon/sdk` | 固定工具链 `packages/sdk/dist/index.js`；需要子路径时按其 package exports 单列，不能用粗前缀替换 |
| 精确 `@openfalcon/ui` | 固定工具链 `packages/ui/dist/index.js`，仅在共享页面明确使用时加入 |
| `dictpen-lib/<feature>` | 本地生成 JS 的已选 feature / 显式 jsTarget 覆盖入口，无覆盖才 universal/root；保留 feature 白名单 |
| 业务框架端口，例如 `@app/platform` | 构建期选择的 framework adapter，不能在共享业务中散落全局查找/机型分支 |

最小构建接口建议为判别联合，而非继续把 OpenFalcon 塞进原厂 quickjs 字段：

```ts
type FrameworkBuild =
  | { framework: 'falcon'; node: string; compilerRoot: string;
      quickjs: string; bigNum: boolean }
  | { framework: 'openfalcon'; node: string; compilerRoot: string;
      compilerRevision: string; entry: string; openSource: boolean;
      minApiLevel?: number }

interface FrameworkWorkerContext {
  project: string
  root: string
  outputRoot: string
  target: string
  jsTarget: string
  arch: 'arm' | 'aarch64'
  framework: FrameworkBuild
  app: {appid: string; appName: string; version: string}
}
```

这只是建议字段，不声称本地 CLI 已接受。若业务源码共用、只有引导不同，可由 prepare 在 staging 生成短 wrapper；如必须保留两个 entry 文件，它们只能是引导 glue，共享页面/服务仍是同一来源。每一矩阵项各自编译、验证、产出 AMR+报告；记录相同业务输入 hash，框架、目标 profile、工具修订、源码/BC5 模式及产物 hash，不能只复制同一包换文件名冒充多框架编译。

## 与本地 CLI 的具体接缝

核对的本地文件为本轮开始时的工作树；集成期间可能由主代理继续修改，不把下列行号当固定上游修订。

| 现有位置 | 可复用 | 必须按 framework 分支处理 |
|---|---|---|
| `cli/build.ts` | 输入白名单、每目标隔离 staging、Git ignored 输出、失败清理、统一版本/appid 和产物报告 | 74–87 行当前先全局强制 Node18/aiot1.0.32；需要移到 falcon 分支。9–15/88–95 行固定要求日期和 BigNum，不能用于 OpenFalcon plugin；分别校验。139–151 行选择 worker 与工具报告，而非总进 falcon-build |
| `cli/falcon-build.ts` | prepare/validate 模式可保留作应用资源边界 | 15–29 行调用 aiot 的 appinfo/build/qjsc/manifest 再 packageApp；OpenFalcon 应有独立 worker，不调用这些阶段 |
| `cli/package.ts` | 路径/文件检查、native 字节一致性、ELF class/e_machine、ARM EABI/hard-float 原则 | 23 行固定 `.falcon_`，26 行比 package.json 身份，29–39 行强制 manifest.cert；OpenFalcon plugin 不产生这个结构。应新校验器或抽共享低层检查，不能删掉旧校验 |
| `cli/publish.ts` | 统一的产物与报告原子发布、前包保留 | 目标目录/报告加入 framework 维度，防止同 target 不同框架相互覆盖；发布不需要知道 AMR 内部格式 |

## 工具验证记录

原有 checkout 保持不动，新的工具链为 `build/community-fusion/openfalcon-toolchain/`；Git HEAD 为固定 `b6b0ad5…`，构建后 tracked 工作树仍为空。实际 Node 为 24.18.1，TypeScript 5.9.3、Vite 6.4.6、Vue compiler 2.7.16、Resvg 2.6.2、Material Symbols 1.2.102 与锁文件一致。

### exFAT 安装边界与处理

先执行 frozen-lock 安装，142 个 npm 包下载完成，但 G: 为 exFAT，默认 pnpm linker 在 undici-types 符号链接时报 EISDIR。改用 `--node-linker=hoisted` 后 npm 依赖复制完成，仍在 workspace 的 `@openfalcon/cli` 链接失败。两次 pnpm 安装命令都不是成功退出，不能记作一次正常 pnpm install。

已逐项确认根目录的 TypeScript/Vite/Vue/图标/Resvg 包可解析，缺失点仅为无法物理创建的 workspace 链接。本轮在该 ignored 工具链中按 `types → sdk → vite-plugin → ui → cli` 使用各自原 tsconfig 直接调用锁定 TypeScript，**五项编译均退出 0**。每项随后将其 package.json 与生成 dist 复制物化到工具链的 `node_modules/@openfalcon/<name>`；plugin 另按其原 build 脚本复制仓内 `qjs-bc5.wasm` 到 dist。不修改上游 TypeScript/C/JSON 源码或锁文件，不生成任何设备 native 库，也没有下载固件或 ARM 编译器。

缓存中的 `build-openfalcon-toolchain.cjs` 记录上述构建与物化过程；`toolchain-build.json` 记录阶段结果。此法是 exFAT 上工作区依赖安装的显式替代，不宣称验证过符号链接布局或 WASM 的 C 源码重建。

### 实际导出与编译产物

动态导入已构建 plugin 得到以下实际 exports：`openfalcon`、`default`、`packDirectoryToAmr`、`compileQuickJsBc5Module`、`compileOpenFalconSfc`、`parseStripCssToStyleMap`、`extractAndEmitMaterialIcons`、`normalizeMdIconName`、`buildStockFallbackAppScript`、`buildStockFallbackIndexScript`、`encodeQuickJsV1EvalModule`、`parseEnvOpenSource`、`persistOpenSourceToManifest`、`promptOpenSourcePreference`、`resolveBuildOpenSourcePolicy`。verifier 实际 exports 为 `parseZipEntries`、`readZipEntryBuffer`、`verifyAmr`。

2026-12-20 08:15:20 UTC，缓存脚本 `probe-openfalcon-build.mjs` 使用同一个 Vue/TypeScript 页面与业务模块、同一 defineApp 引导、同一数字 appid，分别真正调用 plugin/Vite 生成两种包。没有用 mock 编译器、没有改文件名冒充另一模式。

| 模式 | AMR 字节数 / 文件数 | 业务入口 | 上游 verifier |
|---|---|---|---|
| `openSource=true` | 4,433 / 6 | `of_app/app.js`，包含共享业务标记 | `ok=true`，errors=[]，warnings=[] |
| `openSource=false` | 4,645 / 6 | `of_app/app.js.bin`，首字节 0x05；无业务 `.js` | `ok=true`，errors=[]，warnings=[] |

两包均核对 manifest 身份和 mode、根 app/index BC1 首字节 0x01、POSIX 归档路径，且不含 `.ts`/`.vue`。两次构建的输入 hash 相同：`64b936306ce63dff0c1c6e2f8fbbc1ae0ec29c559104f0b9db3feae2f84249d1`。产物与详细记录均在 ignored 的 `build/community-fusion/`，记录文件为 `posc/openfalcon-build-probe.json`。

| 对象 | SHA-256 |
|---|---|
| 固定 pnpm-lock.yaml | `1776ce19609e33d3578da55c2bc40364384badc92b8193c43d66cfbc5dd797bb` |
| dist/qjs-bc5.wasm | `122d519fd391abb0d3cfd386363640f3bddb168f19a4ddc82fa983b90633480e` |
| 可读 JS AMR | `04d55fc0939e8b717a77ca4f254b8fd196686c4a7cf756b672c68f5933adbf58` |
| BC5 AMR | `00244d137487f61420667c6af3fb2eb059ee72a09fade5958fc3432928819b17` |

这是 **OpenFalcon 两种编译模式的实际工具验证**，不是完整的 Falcon×OpenFalcon×设备矩阵验收；统一 CLI 的矩阵由主任务独立构建。本轮没有启动目标 QuickJS 宿主或对这些产物调用 `JS_ReadObject`/模块求值；首字节与离线 verifier 成功仅证明对应结构检查通过。设备安装、有效画面、触控和听音均未在此测试。

### 新 worker 的只读审查快照

主任务新增 worker 后，本轮另按实际编译契约只读核对，未修改任何 CLI 源码。以下为 2026-12-20 16:16–16:19（Asia/Shanghai）的审查快照，后续修复结果由主任务记录：

- `@openfalcon/sdk` 的 Vite string alias 会同时前缀匹配 `/events` 等公开子路径，得到不存在的 `index.js/events`。根 alias 应精确匹配，子路径按 package exports 单列。根 SDK 又包含对 `@openfalcon/types` 的运行时 re-export，固定工具链也需能解析 types；本轮物化的 types 与 SDK 已在真实 smoke 构建中验证可用。
- 当时的 dictpen-lib alias 统一指向 feature 根入口，尚未按显式 jsTarget/target 选覆盖或限制所选 feature；不能由此宣称 target 专属导出已经生效。共享页面没有导 SDK 的最小示例不会暴露这个缺口。
- 保留源 manifest 的 designHeight 是正确的，它是设计缩放参数，不是设备物理/逻辑高度。上游缺失时合法默认 240；worker 若强制其显式存在，应记录为本地收紧规则，不能误说是 plugin 的硬要求，更不能按目标屏高强制覆盖它。
- Node 24 上 `createRequire.resolve('vite')` 已实查解析到 ESM `dist/node/index.js` 且 build 为函数；这在本次环境无阻塞。为避免其他受支持 Node 版本落到 CJS 包装器，按 vite/package.json 定位 ESM 路径更明确。
- tracked source clean + HEAD 不能单独证明 ignored 的 dist/node_modules 正由该修订编译；本轮有独立编译回执与 lock/WASM hash。后续工具报告仍需保持源码修订、构建回执、依赖/编译器文件与产物证据的区分。
