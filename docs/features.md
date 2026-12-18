# 功能目录

| 目录 | 通用入口 | 现有内容 |
|---|---|---|
| `features/core/` | `createPenSDK`、`createCore`、`createViewport`、`createPageScope`、`createFalconSDK`、`SDKError` | 设备信息、布局、页面生命周期、内存暂存、诊断、时间和 Falcon 组合入口 |
| `features/storage/` | `createData`、`hashBytes` | 应用私有逻辑卷、文件 CRUD、容量、临时文件、受限 SQLite；A6P 有对象参数 KV 覆盖 |
| `features/http/` | `createNetwork`、`createFalconTransport`、`createDataDownloadStore` | 精确来源请求、下载/上传、WebSocket、资源更新 |
| `features/camera/` | `createCamera` | 相机端口的权限/取消/销毁外观；没有端口时报 `ENOTSUP` |
| `features/media/` | `createMedia`、`sniffAudioHeader` | 键盘、扫描、音视频、录音、剪贴板、提示音、电量/网络事件，以及精确字节窗口的音频头识别 |
| `features/power/` | `createPower` | 只返回 0–100 的显式电量读取 |
| `features/benchmark/` | `createBenchmark`、`summarizeFrameSamples` | 三种回调间隔采样；目标/读回与回调/呈现统计分开保留 |
| `features/pm/` | `createPermissions` | 权限状态查询、申请、审计事件；纯 JS，走本机回环 HTTP |
| `features/openfalcon/` | `createOpenFalconSDK`、`createOpenFalconStorage` | 显式运行时信息/能力声明、KV 协议适配和共享私有卷；不自动绑定 native HTTP 或媒体 |

每个目录的 `universal/` 是实现；`<target>/` 只在该目标需要覆盖时存在。不要跨目录借用未声明的实现；目标原生库由 `make`/`generate` 处理。

OpenFalcon 的上游契约、六仓库来源和验证边界见 [融合说明](posc-integration.md)。
