# 词典笔 SDK 命令行

从完整 SDK 工作树运行，无需安装此 CLI、无需 C 编译器。目标平台为 `x7p`；输出为一个自包含的 Falcon AMR，不提供推送、安装到设备或系统命令接口。

## 准备本地工具

CLI 本身使用 Node 18 或以上。设备编译使用 **Node 18** 与已安装、已审阅的 **aiot-vue-cli 1.0.32**（含可用的 Vue SFC 解析器、Rollup 和 `qjsc20200705`）。工具缺失时 `doctor` 报错；不会调用 `npx`、`npm install`、第三方安装脚本或自动补丁。只读现有工具，不会往其所在工程写入内容。

在 SDK 根目录设置以下环境变量，指向自己机器上**已安装**的工具。当前 Node 已是 18 时可省略 `PENSDK_NODE18`；不设置 `PENSDK_AIOT_CLI` 时只查找应用本地的 `node_modules/aiot-vue-cli/src/cli.js`。不搜索相邻工程。

```bash
export PENSDK_NODE18='/绝对路径/node'                     # Windows 指向 node.exe
export PENSDK_AIOT_CLI='/绝对路径/aiot-vue-cli/src/cli.js'
# 仅 TS 工程可选；默认从所选 Falcon 工具的依赖中解析 typescript。
# export PENSDK_TYPESCRIPT='/绝对路径/node_modules/typescript'
CLI='packages/cli/bin/pensdk.cjs'
APP='./my-x7p-demo'                                # 应为不存在的新目录
APP_ID='8001234567890123'                          # 示意值，请换成自己的唯一 appid
node "$CLI" create "$APP" --appid "$APP_ID"
node "$CLI" doctor "$APP"
node "$CLI" test "$APP"
node "$CLI" build "$APP"
node "$CLI" verify "$APP/dist/${APP_ID}.0_1_0.amr"
```

示例 appid 仅用于该自检工程。新应用应使用自己的唯一 appid。`doctor` 不带目录时可以单独检查工具、SDK 和预编译库；`build`、`test` 默认使用当前目录。`verify` 不需要 Node 18 编译环境，只需可信的本地 SDK 发布树。CLI 自身测试：`node --test tests/cli*.cjs`（Git Bash 从仓库根运行，设置上述环境变量后包含真实编译测试）。

## 五个命令的边界

| 命令 | 做什么 |
| --- | --- |
| `create <新目录> --appid <编号>` | 从中文模板生成应用及宿主测试，拒绝覆盖；appid 为 `800` 开头的 16 位数字字符串。 |
| `doctor [目录]` | 报告 Node、aiot-vue-cli、qjsc、本地 ESM、预编译 ELF/清单校验结果；传项目目录时也检查配置和入口。 |
| `test [目录]` | 在新暂存区用当前 Node 的测试器执行本项目 `tests/*.test.mjs` 和 `*.test.cjs`；`src/`、`assets/` 和本地 `@dictpen/sdk` 一同可用，不需要 npm。只对已审阅的项目运行，不加载设备 ELF。 |
| `build [目录]` | 从新建暂存区调用实际 Falcon Vue/样式插件、qjsc 和 manifest 生成模块，不执行带上报的 CLI 入口。先校验再原子发布到 `dist/<appid>.<主_次_修订>.amr`；失败保留旧包。 |
| `verify <AMR>` | 在内存中检查本 CLI 的单卷 ZIP 布局、CRC、根 manifest、完整 cert 的每项 size/MD5、QuickJS 配置、能力及 ELF SHA-256；打印整包 SHA-256。不是设备签名验证，也不证明应用已运行。 |

## TypeScript 应用（可选）

普通 JS 工程不需要 TypeScript，未导入的 `.ts` 也不会触发转译。仅在构建图实际引用 `.ts` 或内联 `<script lang="ts">` 时，CLI 才加载本地 **TypeScript 5.9.3**。除版本外，还检查 `lib/typescript.js` 的 SHA-256。可通过 `PENSDK_TYPESCRIPT` 指定完整包目录（不是 `tsc` 或 JS 文件）。找不到、版本错误或摘要不符都会终止构建，保留旧包；不会代为安装。

```ts
// src/label.ts
export function label(count: number): string { return `记录 ${count} 条` }
```

```vue
<!-- src/pages/index/index.vue -->
<template><text>{{ message }}</text></template>
<script lang="ts">
import { label } from '../../label.ts'
export default { data(): { message: string } { return { message: label(3) } } }
</script>
```

- 固定以 `transpileModule` 对单个模块擦除类型，输出 ES2020 / ESNext 模块，再走真实 Falcon 插件和 qjsc；不做跨文件语义类型检查，类型专用导入请写 `import type`。宿主 `test` 仍执行 `*.test.mjs` / `*.test.cjs`，不是 TS 类型检查器。
- 应用入口可用 `src/app.ts`；若 `app.js` 和 `app.ts` 并存，仍以 `app.js` 为准。页面表可引用 `.ts` 或 `.vue`，相对导入支持显式 `.ts` 或省略扩展名（`.js` 优先）。不支持 `.tsx`、`<script setup>` 或外链 SFC 脚本。
- 项目的 `tsconfig.json` 不参与解析依赖或配置 emit。可保留编辑器的 `strict`、`noEmit` 和工程内 `include/exclude` 等设置；`plugins`、`extends`、`files`、项目引用、外部输入和路径重定向会被拒绝。`/// <reference ...>` 不会被用来读取额外文件。排查错误时看 `源文件:行:列 TS错误码`。

## 工程约定

- `src/app.js` 或 `src/app.ts` 导出 `$falcon.App` 子类，`src/app.json` 指定 `pages.index`。支持 `pages`、`meta`、`props`；Vue 页面使用内联 JS/TS 和普通 CSS，静态文件置于 `assets/`。不加载 npm 项目插件、远程样式或任意二进制库。
- `@dictpen/sdk` 解析到 `packages/sdk/index.js`；公开子入口如 `@dictpen/sdk/data.js` 在构建暂存中指向 SDK 同名 ESM，均打入应用字节码。源码用 ESM，相对导入不能越出源码目录。
- `package.json` 中 `pensdk.platform` 固定为 `x7p`。当 `pensdk.capabilities` 含 `native.challenge` 时，`import nativeModule from 'pensdk_native'` 保留为 Falcon 原生模块，库来自 `prebuilds/x7p/libjsapi_pensdk.so`，对照同目录 `manifest.json` 的 `file` 和 `sha256` 检验，包内路径固定为 `libs/arm64/libjsapi_pensdk.so`。能力为 `[]` 时不带库且不能导入该模块。
- **原生许可不可省略。** `native.challenge` 把 `prebuilds/x7p/NOTICE.txt` 原样打入 `assets/licenses/pensdk-native.txt`。另可独立声明 `power.battery`：`@dictpen/sdk/power.js` 接收静态导入的 `pensdk_power`；CLI 只从 `prebuilds/x7p/power/` 读取其 ELF、manifest 及 NOTICE，写入 `libs/arm64/libjsapi_pensdk_power.so`、`assets/licenses/pensdk-power.txt`。两项可单独或同时选用。`verify` 拒绝缺许可、许可内容变化、库摘要不匹配和未声明的额外库。
- **按需加载固件模块。** `pensdk.hostModules` 默认为 `[]`。例如增加 `"hostModules":["storage","sqlite3"]` 后，可静态 `import storage from 'storage'`，并将明确可用的接口注入数据域。不会把宿主模块误解析成 Node 库。只接受 `storage`、`sqlite3`、`global`、`mpp`、`mplayer`、`smta`、`wifi`；模块声明进入 AMR 的 `meta.pensdk`，没有静态导入的模块不加载。可编译不等于该固件可用。
- 媒体模块只暴露相应 SDK 外观：`global.Global` 只提供文本编辑和结果事件，`mpp.audio`/`mplayer.mplayer` 只提供页面播放操作，`smta` 只提供受支持的播放控制和状态，`wifi` 只订阅/取消链路变化而不传原始载荷。不会暴露通用系统执行或网络配置管理。源码只支持静态导入；不放行原始路径型文件系统或系统管理模块。应用代码和本地工具链应事先审阅；此 CLI 不是隔离恶意应用的运行时沙箱。
- 使用 `createPenSDK({falcon: $falcon, native: nativeModule}).native.challenge(value)` 同步调用。展示的原生结果不使用宿主测试替身；成功/失败和 `[pensdk-conformance]` 的运行标识一一对应。
- 此 CLI 写出的 ZIP 使用排序条目和固定时间戳；在相同工程、SDK、预编译库和工具版本下可重复构建并比较 SHA-256。`verify` 仅针对本 CLI 输出格式，不是通用第三方 AMR 解包器。SDK 清单必须通过可信渠道取得；内部 MD5 清单用来检查一致性，不是来源认证。
