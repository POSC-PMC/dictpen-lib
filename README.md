# Dictpen Universual Library

这是为词典笔应用开发的通用库，旨在提供各种在 JS 中与系统调用的基本能力，避免重复造轮子。

## 开始使用

SDK 构建和 CLI 使用 Node.js 22.13 或更高版本。Falcon `aiot-vue-cli 1.0.32` 的编译进程单独使用本地 Node.js 18；通过 `--node` 或 `PENSDK_NODE18` 指定，不需要将 SDK 主进程降级。

```bash
pnpm add dictpen-lib
pnpm exec dictpen-lib configure # 选择你需要的功能
pnpm exec dictpen-lib generate # 选择目标平台并生成二进制依赖
```

选择目标平台后，项目将自动把所需的二进制依赖复制到 `./libs/` 目录中。选择结果保存在项目根目录的 `dictpen-lib.json`。

也可以非交互式配置：

```sh
pnpm exec dictpen-lib configure --features helloworld
pnpm exec dictpen-lib generate --target cvi
```

多个功能使用逗号分隔。特别地，使用 `--features ""` 清空选择。

### 编译 Falcon 应用

在消费项目中安装 `aiot-vue-cli 1.0.32`，并在 `dictpen-lib.json` 显式配置目标与 staging 输入，例如：

```json
{
  "features": ["core", "pm"],
  "build": {
    "targets": {
      "cvi": { "arch": "arm", "quickjs": "20200705", "bigNum": false, "nativeTarget": "cvi" }
    },
    "inputs": ["src", "app_icon.png", "tsconfig.json"]
  }
}
```

```sh
pnpm exec dictpen-lib build . --target cvi --node /path/to/node18
pnpm exec dictpen-lib build . --all --node /path/to/node18
```

`--falcon-cli /path/to/aiot-vue-cli/src/cli.js` 或 `PENSDK_AIOT_CLI` 可指定已有的离线编译器，默认从消费项目依赖解析。命令不隐式下载工具、不上传应用、不安装到设备，也不调用 Falcon CLI 的遥测入口。配置中的目标必须与实际 ABI、QuickJS 和可用模块相符；上述示例不是所有 ARM 设备兼容的声明。

项目必须忽略 `build/` 和 `dist/device/`。每个目标从新的 `build/dictpen-<target>-*` staging 编译，原生库按 ELF 架构和源文件一致性检查，manifest cert 校验后生成 `dist/device/<target>/<appid>.<version>.amr` 及哈希报告。编译或发布失败时保留上一份成功包，`--all` 会继续检查其它目标但最终以非零状态报告失败项。

应用专用原生库可通过 `build.adapter` 指定本地 CommonJS 模块，导出 `prepare({project, root, target, profile, falcon})`，向 staging 的 `root/libs` 准备源码编译产物；可选 `validate(context)` 在生成 manifest 后做额外校验。SDK 不读取或复制项目备份，只有 `build.inputs` 列出的源码/资源进入 staging；不要把构建目录、依赖或用户数据列为输入。

`--appid <独立测试appid>` 只覆盖 staging 身份，不修改原项目配置。安装前仍须核对占用、备份和回滚，不能用它覆盖正式应用。`configure` 会保留已有 build 配置；纯 JavaScript 功能使用 `generate` 时不要求先构建原生库。

然后在项目中导入：

```ts
import helloWorld from "dictpen-lib/helloworld";
```

## 功能

现有功能目录：

| 目录 | 入口 | 内容 |
|---|---|---|
| `features/core` | `createPenSDK` / `createCore` / `createViewport` / `createPageScope` / `createFalconSDK` / `createFalconApp` | 设备信息、布局、页面生命周期、内存 KV、诊断、时间 |
| `features/storage` | `createData` / `hashBytes` | 应用私有逻辑卷、文件 CRUD、容量、临时文件、受限 SQLite |
| `features/http` | `createNetwork` / `createFalconTransport` / `createDataDownloadStore` | 精确来源请求、下载/上传、WebSocket、资源更新 |
| `features/camera` | `createCamera` | 相机端口的授权、取消和销毁外观 |
| `features/media` | `createMedia` / `sniffAudioHeader` | 键盘、扫描、音视频、录音、剪贴板、提示音、事件和保守音频头识别 |
| `features/power` | `createPower` | 0–100 的显式电量读取 |
| `features/benchmark` | `createBenchmark` / `summarizeFrameSamples` | 回调间隔采样；区分目标预算、引擎读回和呈现证据的统计 |
| `features/pm` | `createPermissions` | 服务状态、权限策略查询和审计；HTTP 申请的拒绝会准确报错，授权由认证管理端处理 |
| `features/openfalcon` | `createOpenFalconSDK` / `createOpenFalconStorage` | 显式注入 OpenFalcon 运行时与 KV，复用私有逻辑卷，区分能力声明与实际支持 |
| `features/helloworld` | `helloWorld` | 原生模块最小示例 |

纯 JS 功能不附带 `.so`；`configure` 选中它们时只生成配置，`generate` 只复制有原生实现的 feature。`features/<feature>/native/` 下的 C++ 模块按上文 Makefile 规则构建。公共 TypeScript 声明随 `tsc` 输出；`pnpm typecheck` 做严格检查。

PM 的 `available()` 仅表示查询通道可达；使用 `state()` 查看服务自报的后端/强制状态，旧服务缺失字段返回 `null`，不根据机型或文本猜测。注入的 HTTP 支持原生模块 `{status, body}` 和旧桥接 `{statusCode, data}` 两种已知响应格式；两个状态字段同时存在却不一致时拒绝为 `EINTEGRITY`，不按设备名猜提供器。`createFalconTransport` 采用相同的响应归一化。`query()` 按 deny > ask > allow > 服务 `default_state` 展开；旧服务未提供默认策略时 `defaultState` 为 `null`、未置位能力保守按 deny 展开，需要有效策略时单独 `check()`。策略查询并不保证实际操作成功，权限拒绝仍须在操作处处理。当前 HTTP `/v1/request` 不可信任调用身份而返回 403，SDK 会抛出 EACCES，不代替认证管理端授权。

```ts
import {createCamera} from "dictpen-lib/camera";
import {createPenSDK} from "dictpen-lib/core";
```

OpenFalcon 应用可以使用 `import { createOpenFalconSDK } from "dictpen-lib/openfalcon"`，由应用注入实际 `openfalcon` 和 `storage` 模块。入口不自动绑定 HTTP，也不猜测机型或 ABI；六个 POSC-PMC 仓库的整合范围、许可来源、接口差异与示例见 [POSC-PMC 融合说明](docs/posc-integration.md)。[独立设备测试](examples/openfalcon-device-test/README.md) 可在已核对的原厂 Falcon 上验证 JS 契约和真实存储，不能替代 OpenFalcon native 验收。

补充融合来源 [PenScheduler](docs/penscheduler-integration.md) 的性能证据经验已落实到 `summarizeFrameSamples`；该纯计算入口不会修改系统帧率。

[1232RvE 公开仓库](docs/1232rve-integration.md) 的音频前缀经验已落实到 `sniffAudioHeader`，并记录应用私有状态和布局接入方法；[Stars 筛查](docs/starred-sources.md) 另列相关平台与许可边界。

## 开发构建

运行 `pnpm build` 构建 TypeScript（包括 CLI）和所有已注册的原生目标；仅构建 TypeScript 可运行 `pnpm exec tsc`。运行 `pnpm typecheck` 检查类型，运行 `pnpm test` 构建 TypeScript 并执行测试。统一编译集成测试需要通过 `PENSDK_NODE18` 指定本地 Node 18；测试以独立 Falcon fixture 检查编排，真实应用及实机验证另行记录。

运行 `pnpm format` 使用 Oxfmt 和 Clice 格式化项目；也可以分别运行 `pnpm format:oxfmt` 和 `pnpm format:clice`。Clice 需要安装并加入 `PATH`。

首次克隆后运行 `git submodule update --init --recursive`，然后使用 `make` 构建 C++ 模块。

### Clice 多平台配置

Clice 通过 `compile_commands.json` 获取 C++ 编译参数。本项目使用 Bear 从 Make 构建中生成编译命令，请先安装 Bear、Zig 和 Node.js，并确保它们在 `PATH` 中。然后运行命令初始化：

```sh
node scripts/generate-compile-commands.mjs cvi
```

项目根目录的 `clice.toml` 将该数据库注册为 `cvi` 配置。在 VS Code 中使用 Clice 的 **Switch Build Configuration** 切换配置。

新增编译目标时，为该目标生成独立数据库，并在 `clice.toml` 中增加对应配置。例如目标名为 `other-target`：

```sh
node scripts/generate-compile-commands.mjs other-target
```

```toml
[[rules]]
configuration = "other-target"
compile_commands = ["build/clice/other-target"]
```

### 原生模块构建

每个 feature 的原生代码放在 `features/<feature>/native/`，并在顶层 `Makefile` 注册 feature。默认递归编译该目录下的所有 `.cpp` 文件，模块名为 `dictpenlib_<feature>`。需要自定义时，可添加 `features/<feature>/native/feature.mk`，覆盖 `MODULE` 或 `SOURCES`，或追加编译和链接选项。

项目依赖 quickjs.h，以 submodule 形式包含。需要运行 `git submodule update --init --recursive` 初始化。

支持的编译目标：

| 目标  | 架构     | 输出目录           |
| ----- | -------- | ------------------ |
| `cvi` | `armv7l` | `dist/native/cvi/` |
| `x3s-chn-std` | `aarch64` | `dist/native/x3s-chn-std/` |

在 X3s 上用 `yd_misc_info_tool -r YD_LINUX_SKU_ID -t string` 核对 SKU。目标 `x3s-chn-std` 对应 `OVERHEAD_X3S_SKU_CHN_STD`，实机固件为 `3.4.5`，小程序原生 ABI 使用 AArch64、glibc 2.29 和 QuickJS 2020-07-05。其他 X3s SKU 需要重新核对。

S7P 当前以 `cvi` 作为候选验证目标，不新增未经证实的机型分支。2026-12-04 只读探测到的设备 SKU 为 `OVERHEAD_Y08_SKU_CHN_PLUS`，宿主采用 ARM 32 位 hard-float、glibc 2.33，QuickJS 运行库含 2020-07-05 版本标识。本地原生构建和独立测试应用打包已通过；真机安装、启动命令返回成功，库已映射进宿主，但 `capture` 返回全零透明帧且未取得烟测结果，**真机验收尚未通过**。目前 SSH 再次中断，原生函数调用、Falcon 元数据和实际页面仍待确认，不能把透明空帧判为实机黑屏，也不能据此认定所有 S7P 均兼容。详见 [S7P 交接说明](docs/handoff-s7p.md)。

`examples/device-test` 提供最小独立烟测：仅调用一次原生 `helloWorld()` 并输出设备元数据，不进行存储、业务网络或权限操作。视口宽度取自注入的 Falcon 元数据，缺失时保留渲染器默认值；页面尺寸和字体使用 `vw/vh`。构建示例时应进入该目录运行，以使用其独立的 TypeScript 配置。安装前必须确认测试 appid `8000000000000997` 不与现有应用冲突。

编译 `cvi` 时会定义预处理宏 `DICTPEN_TARGET=cvi`，其值是标识符，可通过预处理器字符串化或令牌拼接使用。

未指定 `TARGET` 时构建所有目标，你可指定 `TARGET` 只构建一个目标。例如：

```sh
make TARGET=cvi
```

编译器默认使用 Zig 工具链提供交叉编译。可通过 `CROSS_CXX` 覆盖目标的默认编译命令，但是自定义工具链时需自行验证架构和运行时兼容性。

可指定 feature（例如 `make helloworld`）。

产物位于 `dist/native/<target>/libjsapi_dictpenlib_<feature>.so`。

可通过 `QUICKJS_INCLUDE` 指定兼容的 QuickJS 头文件目录，通过 `CPPFLAGS`、`CXXFLAGS` 和 `LDFLAGS` 配置 sysroot 及其他选项。

## 项目边界

该项目开发的是一个**通用库**，不包含任何应用逻辑。

该项目提供的所有内容都是对系统**零侵染**的，凡是需要预先安装或修改系统环境的功能都不在本项目范围内。
