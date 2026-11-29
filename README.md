# Dictpen Universual Library

这是为词典笔应用开发的通用库，旨在提供各种在 JS 中与系统调用的基本能力，避免重复造轮子。

## 开始使用

你需要在项目中使用 Node.js 20 或更高版本。不过更高版本下 aiot-vue-cli 可能无法工作，v20 是最好的选择。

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

多个功能使用逗号分隔；使用 `--features ""` 清空选择。

然后在项目中导入：

```ts
import helloWorld from "dictpen-lib/helloworld";
```

## 功能

现有功能目录：

| 目录 | 入口 | 内容 |
|---|---|---|
| `features/core` | `createPenSDK` / `createCore` / `createViewport` / `createPageScope` / `createFalconSDK` | 设备信息、布局、页面生命周期、内存 KV、诊断、时间 |
| `features/storage` | `createData` / `hashBytes` | 应用私有逻辑卷、文件 CRUD、容量、临时文件、受限 SQLite |
| `features/http` | `createNetwork` / `createFalconTransport` / `createDataDownloadStore` | 精确来源请求、下载/上传、WebSocket、资源更新 |
| `features/camera` | `createCamera` | 相机端口的授权、取消和销毁外观 |
| `features/media` | `createMedia` | 键盘、扫描、音视频、录音、剪贴板、提示音、事件 |
| `features/power` | `createPower` | 0–100 的显式电量读取 |
| `features/benchmark` | `createBenchmark` | 空白、内存、显式提交的回调间隔采样 |
| `features/helloworld` | `helloWorld` | 原生模块最小示例 |

纯 JS 功能不附带 `.so`；`configure` 选中它们时只生成配置，`generate` 只复制有原生实现的 feature。`features/<feature>/native/` 下的 C++ 模块按上文 Makefile 规则构建。所有功能实现只有 `.ts` 源文件；`tsc` 的 `.js`/`.d.ts` 输出只进 `dist/`，不提交。`pnpm typecheck` 做严格检查。

```ts
import {createCamera} from "dictpen-lib/camera";
import {createPenSDK} from "dictpen-lib/core";
```

## 开发构建

运行 `pnpm build` 构建 TypeScript（包括 CLI），运行 `pnpm typecheck` 检查类型。CLI 测试使用编译产物，构建后运行 `node --test`。

运行 `pnpm format` 使用 Oxfmt 和 Clice 格式化项目；也可以分别运行 `pnpm format:oxfmt` 和 `pnpm format:clice`。Clice 需要安装并加入 `PATH`。

首次克隆后运行 `git submodule update --init --recursive`，然后使用 `make` 构建 C++ 模块。

### Clice 多平台配置

Clice 通过 `compile_commands.json` 获取 C++ 编译参数。本项目使用 Bear 从 Make 构建中生成编译命令，请先安装 Bear、Zig 和 Node.js，并确保它们在 `PATH` 中：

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

更改编译器、宏、头文件路径或编译选项后，重新捕获受影响目标的数据库；只修改源码通常不需要重新生成。

### 原生模块构建

每个 feature 的原生代码放在 `features/<feature>/native/`，并在顶层 `Makefile` 注册 feature。默认递归编译该目录下的所有 `.cpp` 文件，模块名为 `dictpenlib_<feature>`。需要自定义时，可添加 `features/<feature>/native/feature.mk`，覆盖 `MODULE` 或 `SOURCES`，或追加编译和链接选项；源码路径须相对于项目根目录。

项目依赖 quickjs.h，以 submodule 形式包含。需要运行 `git submodule update --init --recursive` 初始化。

支持的编译目标：

| 目标  | 架构     | 输出目录           |
| ----- | -------- | ------------------ |
| `cvi` | `armv7l` | `dist/native/cvi/` |

编译 `cvi` 时会定义预处理宏 `DICTPEN_TARGET=cvi`，其值是标识符，可通过预处理器字符串化或令牌拼接使用。

未指定 `TARGET` 时构建所有目标；可指定 `TARGET` 只构建一个目标。`cvi` 默认使用 PATH 中的 Zig，以 `zig c++ -target arm-linux-gnueabihf.2.23` 交叉编译（已使用 Zig 0.16.0 验证）。请先安装 Zig，例如：

```sh
make TARGET=cvi
```

可通过 `CROSS_CXX` 覆盖目标的默认编译命令；自定义工具链时需自行验证架构和运行时兼容性。可指定 feature（例如 `make helloworld TARGET=cvi`）；产物位于 `dist/native/<target>/libjsapi_dictpenlib_<feature>.so`。更换编译器、QuickJS 头文件或编译选项后应先执行 `make clean`。可通过 `QUICKJS_INCLUDE` 指定兼容的 QuickJS 头文件目录，通过 `CPPFLAGS`、`CXXFLAGS` 和 `LDFLAGS` 配置 sysroot 及其他选项。

Zig 使用的 libc++ 与设备 Falcon SDK 的 libstdc++ C++ ABI 不一定兼容；跨模块接口应注意 ABI 边界。`helloworld` 的 QuickJS C API 注册和调用已在 glibc 2.23 设备上验证，不能据此推断其他 SDK 接口均兼容。详情见 [真机测试说明](examples/device-test/README.md)。

## 项目边界

该项目开发的是一个**通用库**，不包含任何应用逻辑。

该项目提供的所有内容都是对系统**零侵染**的，凡是需要预先安装或修改系统环境的功能都不在本项目范围内。
