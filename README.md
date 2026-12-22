# Dictpen 开发套件

这是词典笔应用开发套件：按能力提供 JSAPI 适配、平台入口选择、构建与测试工具。原厂已有能力优先使用原厂接口；native 是显式选择的可选扩展，不通过安装一组运行库改变系统环境。

## 开始使用

开发工具使用 Node >=22.13。只有旧版 Falcon 1.0.32 使用单独指定的 Node 18；同版本号的 GitHub 版 Falcon 和 OpenFalcon 使用 SDK 所在的 Node。

```bash
pnpm add dictpen-lib
pnpm exec dictpen-lib configure # 选择你需要的功能
# 纯 JS 功能无需 native 库或 generate
```

选择结果保存在项目根目录的 `dictpen-lib.json`。`generate` 只是显式复制所选 native 模块的旧工具入口，不是默认补库步骤，也不安装系统依赖。

也可以非交互式配置：

```sh
pnpm exec dictpen-lib configure --features core,storage,media
```

多个功能使用逗号分隔。特别地，使用 `--features ""` 清空选择。

然后在项目中导入：

```ts
import { createFalconSDK } from "dictpen-lib/core";
```

## 一套源码，多目标出包

[七目标示例](examples/multi-framework/README.md)共享业务与页面，分别使用原厂 Falcon、固定修订的 GitHub 版 Falcon 和 OpenFalcon 构建链。按[构建指南](docs/multi-framework-build.md)设置工具链后运行 `pnpm exec dictpen-lib build . --all --node /path/to/node18`。用 `extraInputs` 隔离框架入口和资源；回执区分共享输入、附加输入和最终包的摘要。[上游复核与验收交接](docs/handoff-unified-matrix.md)

原厂可选 [原生网络](docs/native-network.md) 提供 HTTPS 分块、TCP/UDP、TLS、mTLS、WSS 和 OpenSSL 常用接口。须显式开启 native 打包并提供 ABI 回执。`miniapp-device` 和 `stock-deploy` 仅在电脑端使用，不进入设备包。见[社区来源](docs/community-fusion.md)与[集成交接](docs/handoff-main.md)。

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

CLI 使用每个 `features/<feature>/feature.json` 的 native 布尔值，不维护另一份功能名单。普通应用 build 的 nativeMode 默认 off；选入 native 功能会拒绝构建，而不是自动调用 make 或查找一组替代库。只有显式设置 `build.nativeMode="package"`、目标 `nativeTarget/nativeAbi` 后，才复制所选模块，并核对其构建回执中的 ABI、QuickJS 日期/BigNum 与文件哈希。可用 `build.nativeRoot` 指向消费项目内的本地 native 构建输出；默认发布的开发套件不附带 dist/native。

传统回调式 JSAPI 可直接组合，无需 C++ 模块：

```ts
const sdk = createFalconSDK({
  falcon: $falcon,
  storageBridge: { api: $falcon.jsapi.storage, callStyle: "callback", timeoutMs: 2000 },
});
await sdk.data.writeFile("settings.json", '{"theme":"dark"}');
```

也可从 storage 单独导入 `createFalconStorage`。适配支持已确认的嵌套方法或 `storage.getStorage` 等扁平方法名，始终保持应用私有作用域；Promise 与 callback 风格显式选择，不失败后偷偷换后端。超时只拒绝结果并忽略迟到回调，不宣称取消了固件底层写入。

同一个 storage 桥接对象使用一套绑定配置并复用适配器，以共享私有卷的串行锁；配置冲突会报 EINVAL，不静默切换协议。缺失键只在有效键列表证明不存在时归为 null，读盘/回复失败不会当作空数据。

### 渲染层测量与手动缩放

硬件面板尺寸、Falcon 环境尺寸、Canvas buffer 尺寸和实际可绘制布局是不同证据。`measureViewport` 只接受显式测量端口回传的 `canvas-layout`/`renderer-layout`，返回实际 width/height、等比 scale/left/top 及 toScreen/fromScreen；不读全局 DOM，也不以硬件元数据填补失败结果。raw 触控仍需独立校准矩阵。

```ts
import { measureViewport } from "dictpen-lib/core";
// 在该固件已完成 Canvas/渲染布局后，由应用提供真实布局回执。
const task = measureViewport({
  measure: () => renderLayoutPort.measure(),
  designWidth: 1000,
  designHeight: 300,
});
page.pageScope.own(task.cancel);
const viewport = await task.result;
app.applyMeasuredViewport(viewport);
const point = viewport.toScreen(250, 150);
```

`app` 由 `createFalconApp` 创建，并显式注入 `display.applyUnscaledViewport(app, {width,height})`。该平台端口负责已验证的应用内 1:1/取消自动缩放设置并同步返回 true，业务只使用一次手动映射；不能再同时传旧 setViewPort 配置。SDK 不凭 setter 名字猜“已经关闭缩放”，缺少这个端口报 ENOTSUP；不修改全局缩放/系统配置。测量有界超时，取消会拒绝等待并使旧测量不能再次应用。单纯设置 canvas.width 后读回同一值不算布局探测；具体固件的探测/去缩放端口和实际触控仍须设备验收。

权限功能通过 `import { createPermissions } from "dictpen-lib/pm"` 单独组合；它不加入 `createPenSDK` 的通用领域白名单，也没有 native `.so`。访问状态/策略会返回 host 或服务实际报告值；普通 app 身份不受服务端信任时，申请接口按 EACCES 拒绝，不把查询通道可达当作授权。

融合增量提供 `dictpen-lib/openfalcon` 的 `createOpenFalconSDK({runtime, storage})`：显式注入 OpenFalcon 的 getRuntimeInfo/getCapabilities 和同步 getItem/setItem/keysSync，缺失字段保留 null，KV 写后读回不保证磁盘持久化；不自动绑定 HTTP/native。benchmark 的 `summarizeFrameSamples({source, intervalsMs, targetFps?, readbackFps?})` 区分 timer/animation-callback/presentation，回调频率不代表上屏 FPS。media 的 `sniffAudioHeader(bytes)` 保留 TypedArray/DataView 字节窗口，仅识别标签/容器前缀，不代表完整解码或播放支持。OpenFalcon 自带纯 JS 清单，无需修改 CLI 名单。设备探针源码见 [独立示例](examples/openfalcon-device-test/README.md)。

接口核对来源：[OpenFalcon](https://github.com/POSC-PMC/OpenFalcon/tree/193670e4aafccf87b07d1e92cf40ecf1595a3f84)、[OpenFalcon-SDK](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/b6b0ad5685118c0dea333ae84838b1dfd78d01ea)、[PenScheduler](https://github.com/VFearIE/PenScheduler/tree/38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc)。音频签名参考 [1232RvE 的 MIT 源码](https://github.com/1232RvE/kugou-netease-qq-music-decode/tree/548776cade8d8ace84192c944b926407fc21fdc7)，完整声明随实现保留。研究、截图、设备日志与构建结果保留在本地或 PR 正文，不作为 SDK 源码提交。

```ts
import { createCamera } from "dictpen-lib/camera";
import { createPenSDK } from "dictpen-lib/core";
```

`createPenSDK({falcon, legacy}).device.logicalSize()` 只读取显式宿主的完整逻辑尺寸对（优先 falcon.env，缺失时才查注入的 legacy.env），附带来源，不旋转、不混合不同来源的宽高，也不查找全局宿主或型号预设。缺少有效完整尺寸报 ENOTSUP。它是宿主逻辑元数据，不能代替上面的 `measureViewport` 渲染测量、物理面板画像或触控标定。

## 原厂 miniapp 设备工具（仅 Node）

`dictpen-lib/miniapp-device` 提供 host-side `createMiniappDeviceTools()`：显式 serial 设备选择、结构化枚举错误、只读 uname profile、设备实际 CLI 帮助证据、经帮助核验的日志快照与唯一截图。它不导入 OpenFalcon agent、不猜固件或显示布局，也没有任意 shell、安装/停机/备份部署入口。详细契约见 [设备工具说明](features/miniapp-device/README.md)。

```js
import { createMiniappDeviceTools } from "dictpen-lib/miniapp-device";
const tools = createMiniappDeviceTools({ timeoutMs: 10000 });
const inventory = tools.listDevices();
const serial = process.env.PEN_SERIAL;
if (!serial) throw new Error("Select a device and set PEN_SERIAL");
const device = tools.device(serial);
const profile = device.profile();
const help = device.help();
```

`snapshotLogs()` 只使用该设备实际存在且帮助证实的非 follow logread 导出；无此证据报 ENOTSUP，不猜日志路径。截图显式调用 `capture({diagnosticScratch:true})`，仅创建/清理 SDK 独占临时目录，通过两次 pull 校验 PNG 稳定副本；不更改应用 storage 或状态。快照字节标记为私有数据，不打印或提交。设备认证需求交人工，SDK 不代为认证或切换目标。此模块不加入 Falcon/QuickJS 应用运行时依赖。

### 可选的主机工具

触控和更新是独立的 Node 子路径，不属于上面的诊断入口，也不在 `configure` 中选择。`dictpen-lib/miniapp-device/touch` 需要现场探测和同设备标定；`dictpen-lib/miniapp-device/update` 只对应已验证的原厂槽位格式，正常退出应用并校验电脑端备份后才允许同身份升级。不能用它替代首次安装或通用恢复工具。见[设备工具说明](features/miniapp-device/README.md)。

可选的 [原生 WebSocket 构建与库校验](features/miniapp-native/README.md)通过 `dictpen-lib/miniapp-native/build`、`dictpen-lib/miniapp-native/keyboard-build`、`dictpen-lib/miniapp-native/verify-libs` 在主机执行。固件头文件、外部键盘和工具链不随 npm 包分发，不会在安装阶段下载。不同设备仍须分别核对 ABI 和宿主导出。

## 开发构建

`pnpm build` 只构建开发套件 TypeScript，`pnpm build:native` 才显式进入 Make 流程，`pnpm typecheck` 检查类型。`pnpm test` 执行根 test 与可选原生扩展的主机测试；Falcon 构建 fixture 需设置 `PENSDK_NODE18`。见[基线整合交接](docs/handoff-consolidation.md)。

### 统一 Falcon 应用构建

消费项目显式配置 build 目标，例如 `build.targets.x7p = {"arch":"aarch64","jsTarget":"x7p","quickjs":"20200705","bigNum":false}`、`build.inputs = ["src","tsconfig.json"]`。编译 staging 中按 `features/<能力>/<jsTarget>/index.js` → universal → 根入口解析；不改消费项目源文件，消费项目自己配置的别名优先。jsTarget 是 JSAPI/平台适配选择，nativeTarget/nativeAbi 是 ELF/运行库选择，两者分开，不由营销型号推断。显示/触控与 API 行为仍通过显式 profile 或注入端口收口。

```sh
pnpm exec dictpen-lib build . --target x7p --node /path/to/node18 --falcon-cli /path/to/aiot-vue-cli/src/cli.js
pnpm exec dictpen-lib build . --all --node /path/to/node18
```

应用需忽略 `build/` 和 `dist/device/`。每目标独立 staging，应用源码来自 `build.inputs` 与目标的 `extraInputs`；原厂校验 manifest cert、native 字节一致性和 ELF ABI 后发布 AMR 与哈希报告。失败保留此前成功包。命令不下载编译器、不安装设备、不调用编译器遥测入口。`--appid` 仅覆盖 staging 测试身份。应用专用 native 可配置本地 build.adapter 导出 prepare(context)/validate(context)，不耦合进入通用 feature。

### 真机测试

`examples/device-test` 是使用 uvu 断言的 Falcon 测试小程序，用于编写实机测试。完成一个模块后，在这里创建测试文件并编写测试。

运行 `pnpm format` 使用 Oxfmt 和 Clice 格式化项目；也可以分别运行 `pnpm format:oxfmt` 和 `pnpm format:clice`。Clice 需要安装并加入 `PATH`。

只有开发 native 扩展时才需 `git submodule update --init --recursive` 准备匹配 SDK；纯 JS 使用和构建不需要这个步骤。

### Clice 多平台配置

Clice 通过 `compile_commands.json` 获取 C++ 编译参数。本项目使用 Bear 从 Make 构建中生成编译命令，请先安装 Bear 和下文所述的交叉编译器。然后运行命令初始化所有目标：

```sh
make compile-commands TARGET=cvi NATIVE_ABI=armhf-glibc-device QUICKJS_VERSION=20200705 QUICKJS_BIGNUM=false
```

项目根目录的 `clice.toml` 将该数据库注册为 `cvi` 配置。在 VS Code 中使用 Clice 的 **Switch Build Configuration** 切换配置。

也可以指定单个目标；新增目标后，还需在 `clice.toml` 中增加对应配置。例如目标名为 `other-target`：

```sh
make compile-commands TARGET=other-target NATIVE_ABI=firmware-abi-tag QUICKJS_VERSION=20200705 QUICKJS_BIGNUM=false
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
make TARGET=cvi helloworld NATIVE_ABI=armhf-glibc-device QUICKJS_VERSION=20200705 QUICKJS_BIGNUM=false
```

默认使用 Linaro GCC 6.3.1（2017.05）的 `arm-linux-gnueabihf-g++`，安装位置为 `~/.local/opt/gcc-linaro-6.3.1-2017.05/`。对于 x64 Linux 开发机，可从[工具链镜像](https://github.com/rockchip-toybrick/gcc-linaro-6.3.1-2017.05-x86_64_arm-linux-gnueabihf)获取：

```sh
mkdir -p ~/.local/opt
git clone https://github.com/rockchip-toybrick/gcc-linaro-6.3.1-2017.05-x86_64_arm-linux-gnueabihf.git ~/.local/opt/gcc-linaro-6.3.1-2017.05
```

其他平台可能需要自己寻找合适的工具链。工具链应匹配设备的 ARM hard-float、glibc 和 libstdc++ ABI。可通过 `CROSS_CXX` 覆盖编译器路径，更换编译器后使用 `make -B TARGET=cvi` 强制重建。

可指定 feature（例如 `make helloworld`）。

产物位于 `dist/native/<target>/libjsapi_dictpenlib_<feature>.so`，旁边的 JSON 回执由本次构建生成，不提交 Git。对象缓存按 ABI/QuickJS 配置隔离，显式 native build 总会重新链接，避免用旧目标产物重写回执。nativeAbi 是开发者核对固件后填写的 ABI 标记，不是工具凭 ELF 推断出的 libc 兼容证明；仍需检查动态依赖、符号版本并真机验收。

输出使用 `-shared`，是可加载 JSAPI `.so`；JQUtil 的对象文件链接进模块，不等于把整个 Falcon/QuickJS/libc 静态打包。是否带 C++ 静态运行库取决于所用工具链/链接选项，当前没有统一添加 `-static`。不要通过打包另一套 libc、Falcon 或 OpenSSL 来掩盖 ABI 不匹配。

可通过 `SDK_INCLUDE` 指定兼容的 SDK 头文件目录，通过 `CPPFLAGS`、`CXXFLAGS` 和 `LDFLAGS` 配置 sysroot 及其他选项。

## 项目边界

该项目是模块化**开发套件**，不包含业务应用逻辑。原厂能力走 JSAPI 适配；缺失能力必须明确返回 ENOTSUP 或显式配置 native 扩展。

该项目提供的所有内容都是对系统**零侵染**的，凡是需要预先安装或修改系统环境的功能都不在本项目范围内。

“一个应用提供共享能力”保留为未来可选服务方案：先有版本化协议、能力/身份边界和对应平台实现，再通过现有注入端口接入。单个进程中的动态库搜索路径、注册名和 ABI 不保证能安全地跨所有 miniapp 共享；当前不依赖共享补库应用，不修改全局 loader/系统目录，也不在普通构建中部署常驻组件。

## LICENSE

项目按照 LGPL v3 许可协议开源，详见 LICENSE 文件。

简要说明：

- 你可以在闭源项目中使用该库，但是不能做任何修改
- 如果你修改了该库的源代码并发布，你必须开源你的修改
