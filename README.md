# DictPen Universal Library

为词典笔应用开发的通用 JS/TS 能力库。目标是让应用按**功能**取用系统能力，避免每个项目重复实现相机、HTTP、存储、媒体等适配；不包含应用业务逻辑。

## 安装与选择

本仓库是内部包。取得私仓权限或内部 tarball 后：

```bash
pnpm add dictpen-lib
pnpm exec dictpen-lib configure        # 选择功能
pnpm exec dictpen-lib target x7p       # 选择目标平台，复制固定二进制到 ./libs/
```

`configure` 会写出 `dictpen-lib.config.json` 和静态入口 `dictpen-lib.generated.js`；`target` 会校验目标描述及 SHA-256 后复制所需库。已有不同内容的 `libs/` 文件默认拒绝覆盖，确认后才使用 `--force`。非交互环境可用：

```bash
pnpm exec dictpen-lib configure --features core,http,storage --target a6p
pnpm exec dictpen-lib target x7p
pnpm exec dictpen-lib generate
pnpm exec dictpen-lib list
```

```js
import * as lib from './dictpen-lib.generated.js'

const sdk = lib.core.createPenSDK({falcon: $falcon})
lib.camera.createCamera({ports: {camera}, authorize})
```

也可以直接按功能导入：`import {createCamera} from 'dictpen-lib/camera'`。目标覆盖由 `configure` 固化成静态 import，不在设备上运行时探测。

## 工程栈

- **包管理**：pnpm（`packageManager` 固定为 `pnpm@11.18.0`）；`pnpm test`、`pnpm typecheck`。
- **TypeScript**：公共声明是发布接口；`tsconfig.json` 做严格检查。C++ 到 TS 的自动生成尚未选型，当前声明由公共接口维护，不能让生成器改写手写契约。
- **原生层**：C++23 + `make`，GCC 或 Clang 均可；只暴露 C ABI。`make -C native test` 在主机验证。
- **语言服务器**：clice 或 clangd 读取 `native/compile_commands.json`；本机安装 `bear` 后运行 `make -C native compile-commands`。生成文件不提交。
- **分发**：默认由发布流程按 ABI 提供预编译原生库，用户机器不需要编译器；源码构建是维护者路径。具体“四套指令集”的 triple 尚未确认，不能用未验证的 ABI 名称冒充已发布产物。详见[原生层](native/README.md)和[工程约定](docs/native.md)。

## 目录

```
camera/
  universal/          # 跨目标可用的相机外观
  <target>/           # 仅当该目标有独立实现时存在
http/
  universal/          # 请求、传输、WebSocket、资源更新
core/
  universal/          # 设备信息、布局、页面、KV、诊断、组合入口
  x7p/                # 目标覆盖，重新导出完整 core 接口
storage/
  universal/          # 私有逻辑卷、文件、受限 SQLite
  a6p/                # 已核对的对象参数 KV 覆盖
media/universal/
power/
  universal/
  x7p/                # 固定电量后端与库
benchmark/universal/
targets/<id>/          # 身份、约束、固定库清单、显式 adapter
bin/dictpen-lib.mjs    # configure / target / generate
lib/                   # 配置、目标解析、SHA-256 校验
docs/                  # 目录规则与功能说明
```

解析顺序是 `feature/<target>/index.js` → `feature/universal/index.js`。目标 ID 必须显式选择；不从屏幕尺寸、芯片、产品名相似性或设备标签自动猜型号。详见[目录与解析规则](docs/architecture.md)和[功能说明](docs/features.md)。

## 目标

| ID | 产品 | 级别 | 固定库 |
|---|---|---|---|
| `x7p` | X7P | 历史实机记录 | core + power |
| `a6p` | A6 Pro | 构建资料 + Falcon KV | 无 |
| `s6p` | S6 Pro | 构建资料 | 无 |
| `x5` | X5 | 构建资料 | 无 |
| `a7` / `a7p` | A7 / A7 Pro | 识别 | 无 |
| `x8p` | X8P | 识别 | 无 |
| `space` | Space | 识别 | 无 |
| `x6pro` | X6 Pro | 识别 | 无 |
| `s7pro` / `x5pro` | S7 Pro / X5 Pro | 识别 | 无 |
| `x7` | X7 | 识别 | 无 |
| `p5` | P5 | 识别 | 无 |

“识别”只表示有明确身份和可核对约束，不代表该目标已构建或运行。只有 `x7p` 当前带已验证的随包 ELF；不要把它复制给其他目标。详细来源和限制在各 `targets/<id>/README.md`。

## 功能

| 目录 | 入口 | 内容 |
|---|---|---|
| `core` | `createPenSDK` / `createCore` / `createViewport` / `createPageScope` / `createFalconSDK` | 设备信息、布局、页面生命周期、KV、诊断、时间 |
| `storage` | `createData` / `hashBytes` | 应用私有卷、文件 CRUD、容量、临时文件、受限 SQLite |
| `http` | `createNetwork` / `createFalconTransport` / `createDataDownloadStore` | 精确来源请求、下载/上传、WebSocket、资源更新 |
| `camera` | `createCamera` | 相机端口的授权、取消和销毁外观 |
| `media` | `createMedia` | 键盘、扫描、音视频、录音、剪贴板、提示音、事件 |
| `power` | `createPower` | 0–100 的显式电量读取；X7P 固定后端 |
| `benchmark` | `createBenchmark` | 空白/内存/显式提交的回调间隔采样 |

## 项目边界

本项目提供**通用库**，不包含应用逻辑，也不对系统做侵入式修改：不需要预装服务、修改系统分区或安装系统扩展。缺少宿主能力时返回 `ENOTSUP`，缺少授权时返回 `EACCES`，完整性不符时返回 `EINTEGRITY`。目标库只从 `targets/<id>/target.json` 的固定清单复制，源和目标路径都限制在允许目录内。

## 验证

```bash
pnpm test
pnpm typecheck
pnpm native:test
```

测试覆盖迁移后的 core/storage/http/media/camera/power/benchmark 接口、目标描述、X7P 固定库 SHA-256、`configure`/`target` 生成与复制、路径越界和覆盖拒绝；C++ 骨架分别用 GCC 和 Clang 验证。主机测试通过不等于任何真机已验收。

## 历史

旧的“每机型一个子仓”布局已由本目录结构取代：13 个 `dictpen-adapter-*` 远端仓已删除，`dictpen-sdk-runtime` 保留作历史归档。迁移前的完整主仓引用、离线包和 14 个子仓镜像已做本地备份；旧分支为 `feat/model-submodules`（提交 `ad23399`）。
