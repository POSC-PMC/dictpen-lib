# 功能目录

| 目录 | 通用入口 | 现有内容 |
|---|---|---|
| `core/` | `createPenSDK`、`createCore`、`createViewport`、`createPageScope`、`createFalconSDK`、`SDKError` | 设备信息、布局、页面生命周期、内存暂存、诊断、时间和 Falcon 组合入口 |
| `storage/` | `createData`、`hashBytes` | 应用私有逻辑卷、文件 CRUD、容量、临时文件、受限 SQLite；A6P 有对象参数 KV 覆盖 |
| `http/` | `createNetwork`、`createFalconTransport`、`createDataDownloadStore` | 精确来源请求、下载/上传、WebSocket、资源更新 |
| `camera/` | `createCamera` | 相机端口的权限/取消/销毁外观；没有端口时报 `ENOTSUP` |
| `media/` | `createMedia` | 键盘、扫描、音视频、录音、剪贴板、提示音、电量/网络事件 |
| `power/` | `createPower` | 只返回 0–100 的显式电量读取；X7P 有固定后端 |
| `benchmark/` | `createBenchmark` | 空白、内存、显式提交三种回调间隔采样 |

每个目录的 `universal/` 是实现；`<target>/` 只在该目标需要覆盖时存在。目标描述与固定库见 `targets/`，不要跨目录借用未声明的实现。
