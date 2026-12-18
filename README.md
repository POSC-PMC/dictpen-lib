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

多个功能使用逗号分隔。特别地，使用 `--features ""` 清空选择。

然后在项目中导入：

```ts
import helloWorld from "dictpen-lib/helloworld";
```

## 功能

现有功能目录：

| 目录                   | 入口                                                                                     | 内容                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `features/core`        | `createPenSDK` / `createCore` / `createViewport` / `createPageScope` / `createFalconSDK` | 设备信息、布局、页面生命周期、内存 KV、诊断、时间      |
| `features/storage`     | `createData` / `hashBytes`                                                               | 应用私有逻辑卷、文件 CRUD、容量、临时文件、受限 SQLite |
| `features/http`        | `createNetwork` / `createFalconTransport` / `createDataDownloadStore`                    | 精确来源请求、下载/上传、WebSocket、资源更新           |
| `features/camera`      | `createCamera`                                                                           | 相机端口的授权、取消和销毁外观                         |
| `features/media`       | `createMedia`                                                                            | 键盘、扫描、音视频、录音、剪贴板、提示音、事件         |
| `features/power`       | `createPower`                                                                            | 0–100 的显式电量读取                                   |
| `features/benchmark`   | `createBenchmark`                                                                        | 空白、内存、显式提交的回调间隔采样                     |
| `features/helloworld`  | `helloWorld`                                                                             | 原生模块最小示例                                       |
| `features/querystring` | `parse` / `stringify` / `decode` / `encode`                                              | 查询字符串解析和序列化                                 |
| `features/buffer`      | `Buffer`                                                                                 | Node.js Buffer                                         |

纯 JS 功能不附带 `.so`；`configure` 选中它们时只生成配置，`generate` 只复制有原生实现的 feature。`features/<feature>/native/` 下的 C++ 模块按上文 Makefile 规则构建。公共 TypeScript 声明随 `tsc` 输出；`pnpm typecheck` 做严格检查。

CLI 通过 `features/<feature>/feature.json` 中的 `{"native":false}` 或 `{"native":true}` 确定功能的发布依赖；缺少或格式错误的声明会拒绝 configure/generate/build。新增纯 JS 模块登记 `native:false`，不要复制维护 CLI 内的平行白名单。发布包把这些声明与 `dist` 一并分发。`dictpen-lib build` 遇到 native feature 时，先使用已生成的 `dist/native/<target>/` 模块；源代码检出中若 feature 有 native 源码且尚无该目标产物，可按选定 feature 构建。此路径不会为纯 JS 功能触碰 make，也不会在已发布包中臆造本地源码。

权限功能通过 `import { createPermissions } from "dictpen-lib/pm"` 单独组合；它不加入 `createPenSDK` 的通用领域白名单，也没有 native `.so`。访问状态/策略会返回 host 或服务实际报告值；普通 app 身份不受服务端信任时，申请接口按 EACCES 拒绝，不把查询通道可达当作授权。

融合增量提供 `dictpen-lib/openfalcon` 的 `createOpenFalconSDK({runtime, storage})`：显式注入 OpenFalcon 的 getRuntimeInfo/getCapabilities 和同步 getItem/setItem/keysSync，缺失字段保留 null，KV 写后读回不保证磁盘持久化；不自动绑定 HTTP/native。benchmark 的 `summarizeFrameSamples({source, intervalsMs, targetFps?, readbackFps?})` 区分 timer/animation-callback/presentation，回调频率不代表上屏 FPS。media 的 `sniffAudioHeader(bytes)` 保留 TypedArray/DataView 字节窗口，仅识别标签/容器前缀，不代表完整解码或播放支持。OpenFalcon 自带纯 JS 清单，无需修改 CLI 名单。设备探针源码见 [独立示例](examples/openfalcon-device-test/README.md)。

接口核对来源：[OpenFalcon](https://github.com/POSC-PMC/OpenFalcon/tree/193670e4aafccf87b07d1e92cf40ecf1595a3f84)、[OpenFalcon-SDK](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/b6b0ad5685118c0dea333ae84838b1dfd78d01ea)、[PenScheduler](https://github.com/VFearIE/PenScheduler/tree/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc)。音频签名参考 [1232RvE 的 MIT 源码](https://github.com/1232RvE/kugou-netease-qq-music-decode/tree/548776cade8d8ace84192c944b926407fc21fdc7)，完整声明随实现保留。研究、截图、设备日志与构建结果保留在本地或 PR 正文，不作为 SDK 源码提交。

```ts
import { createCamera } from "dictpen-lib/camera";
import { createPenSDK } from "dictpen-lib/core";
```

## 开发构建

运行 `pnpm build` 构建 TypeScript（包括 CLI）与注册原生模块，运行 `pnpm typecheck` 检查类型。`pnpm test` 编译并执行根 test 目录回归，不递归执行 build 中的外部项目；Falcon 构建 fixture 需设置 `PENSDK_NODE18` 指向本地 Node 18。

### 统一 Falcon 应用构建

SDK 主进程需要 Node >=22.13，aiot-vue-cli 1.0.32 的编译子进程使用显式本地 Node 18。消费项目的 `dictpen-lib.json` 保留已选 features，并显式配置 build 目标，例如 `build.targets.x7p = {"arch":"aarch64","quickjs":"20200705","bigNum":false}`、`build.inputs = ["src","tsconfig.json"]`。原生 feature 还需 profile.nativeTarget 对应已构建目标；不要由型号名猜 ABI。

```sh
pnpm exec dictpen-lib build . --target x7p --node /path/to/node18 --falcon-cli /path/to/aiot-vue-cli/src/cli.js
pnpm exec dictpen-lib build . --all --node /path/to/node18
```

应用需忽略 `build/` 和 `dist/device/`。每目标独立 staging，只复制 build.inputs；校验 manifest cert、native 字节一致性和 ELF ABI 后原子发布 AMR 与哈希报告。失败保留此前成功包。命令不下载编译器、不安装设备、不调用编译器遥测入口。`--appid` 仅覆盖 staging 测试身份。应用专用 native 可配置本地 build.adapter 导出 prepare(context)/validate(context)，不耦合进入通用 feature。

### 真机测试

`examples/device-test` 是使用 uvu 断言的 Falcon 测试小程序，用于编写实机测试。完成一个模块后，在这里创建测试文件并编写测试。

运行 `pnpm format` 使用 Oxfmt 和 Clice 格式化项目；也可以分别运行 `pnpm format:oxfmt` 和 `pnpm format:clice`。Clice 需要安装并加入 `PATH`。

首次克隆后运行 `git submodule update --init --recursive`，然后使用 `make` 构建 C++ 模块。

### Clice 多平台配置

Clice 通过 `compile_commands.json` 获取 C++ 编译参数。本项目使用 Bear 从 Make 构建中生成编译命令，请先安装 Bear 和下文所述的交叉编译器。然后运行命令初始化所有目标：

```sh
make compile-commands
```

项目根目录的 `clice.toml` 将该数据库注册为 `cvi` 配置。在 VS Code 中使用 Clice 的 **Switch Build Configuration** 切换配置。

也可以指定单个目标；新增目标后，还需在 `clice.toml` 中增加对应配置。例如目标名为 `other-target`：

```sh
make compile-commands TARGET=other-target
```

```toml
[[rules]]
configuration = "other-target"
compile_commands = ["build/clice/other-target"]
```

### 原生模块构建

每个 feature 的原生代码放在 `features/<feature>/native/`，并在顶层 `Makefile` 注册 feature。默认递归编译该目录下的所有 `.cpp` 文件，模块名为 `dictpenlib_<feature>`。需要自定义时，可添加 `features/<feature>/native/feature.mk`，覆盖 `MODULE` 或 `SOURCES`，或追加编译和链接选项。

项目通过 `iot_miniapp_sdk` submodule 提供 QuickJS 和 Falcon 接口头文件。需要运行 `git submodule update --init --recursive` 初始化。原生模块使用 C++14。

支持的编译目标：

| 目标  | 架构     | 输出目录           |
| ----- | -------- | ------------------ |
| `cvi` | `armv7l` | `dist/native/cvi/` |

编译 `cvi` 时会定义预处理宏 `DICTPEN_TARGET=cvi`，其值是标识符，可通过预处理器字符串化或令牌拼接使用。

未指定 `TARGET` 时构建所有目标，你可指定 `TARGET` 只构建一个目标。例如：

```sh
make TARGET=cvi
```

默认使用 Linaro GCC 6.3.1（2017.05）的 `arm-linux-gnueabihf-g++`，安装位置为 `~/.local/opt/gcc-linaro-6.3.1-2017.05/`。对于 x64 Linux 开发机，可从[工具链镜像](https://github.com/rockchip-toybrick/gcc-linaro-6.3.1-2017.05-x86_64_arm-linux-gnueabihf)获取：

```sh
mkdir -p ~/.local/opt
git clone https://github.com/rockchip-toybrick/gcc-linaro-6.3.1-2017.05-x86_64_arm-linux-gnueabihf.git ~/.local/opt/gcc-linaro-6.3.1-2017.05
```

其他平台可能需要自己寻找合适的工具链。工具链应匹配设备的 ARM hard-float、glibc 和 libstdc++ ABI。可通过 `CROSS_CXX` 覆盖编译器路径，更换编译器后使用 `make -B TARGET=cvi` 强制重建。

可指定 feature（例如 `make helloworld`）。

产物位于 `dist/native/<target>/libjsapi_dictpenlib_<feature>.so`。

可通过 `SDK_INCLUDE` 指定兼容的 SDK 头文件目录，通过 `CPPFLAGS`、`CXXFLAGS` 和 `LDFLAGS` 配置 sysroot 及其他选项。

## 项目边界

该项目开发的是一个**通用库**，不包含任何应用逻辑。

该项目提供的所有内容都是对系统**零侵染**的，凡是需要预先安装或修改系统环境的功能都不在本项目范围内。

## LICENSE

项目按照 LGPL v3 许可协议开源，详见 LICENSE 文件。

简要说明：

- 你可以在闭源项目中使用该库，但是不能做任何修改
- 如果你修改了该库的源代码并发布，你必须开源你的修改
