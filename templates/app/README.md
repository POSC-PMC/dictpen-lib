# x7p 原生自检应用

这是一个应用内挑战示例。页面挂载或点击「重新验证」后，以本次时间戳的低 32 位调用随包的 `pensdk_native.challenge`，对比 JS 计算的期望值。`SDK PASS`、本次运行标识和输入/期望/返回值同时可见；失败不以 JS 模拟成功。输出 `[pensdk-conformance]` 的单行日志方便按运行标识核对。页面不读写文件、不联网。

从 SDK 仓库运行 `node packages/cli/bin/pensdk.cjs test <本工程目录>`，执行此工程 `tests/` 下的本地测试。再用 `doctor <本工程目录>`、`build <本工程目录>`，产物在本工程 `dist/` 下。`verify <AMR 文件>` 可以离线复核。宿主测试不会加载设备 ELF，也不等同于设备验证。工具路径配置见 SDK 的 `packages/cli/README.md`。

- 在 `src/pages/index/index.vue` 改页面，在 `src/app.json` 登记页面；界面使用内联 JS（或 `<script lang="ts">`）和 CSS，也可从 `src/` 静态导入 `.ts`。仅 TS 工程需本机已有 TypeScript 5.9.3；用法见 CLI 的 TypeScript 一节。
- `src/app.js` 提供 Falcon 应用类。使用 `import { createPenSDK } from '@dictpen/sdk'` 引入本地 SDK。通过 `package.json` 调整 `appName`、`version`，不要沿用别人的 `appid`。
- 其他固件模块必须在 `pensdk.hostModules` 中逐项声明，例如 `["storage","sqlite3"]`；不要假定目标固件实现了所有接口。可选的 `power.battery` 后端、固件媒体模块及其安全边界见 CLI 使用说明。
- 只有 `pensdk.capabilities` 声明 `native.challenge` 的应用才能导入 `pensdk_native`，并将固定 x7p 预编译库装入 AMR。纯 JS 工程可将能力设为 `[]` 并同时删去该导入与调用。
