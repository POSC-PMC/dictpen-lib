# 功能目录

融合新增：`features/openfalcon/` 导出 `createOpenFalconSDK/createOpenFalconStorage` 并以自身清单声明纯 JS；benchmark 增加 `summarizeFrameSamples`，media 增加 `sniffAudioHeader`。使用约束与来源见根 README。

开发套件补充入口：core 的 `measureViewport` 提供渲染布局测量与手动坐标映射，`createFalconApp` 通过显式应用级 display 端口应用测量；storage 的 `createFalconStorage` 适配原厂回调/Promise JSAPI，不要求附带 native。普通构建仅 JS，nativeMode 默认 off，具体约束见根 README。

| 目录                  | 通用入口                                                                                         | 现有内容                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `features/core/`      | `createPenSDK`、`createCore`、`createViewport`、`createPageScope`、`createFalconSDK`、`SDKError` | 设备信息、布局、页面生命周期、内存暂存、诊断、时间和 Falcon 组合入口                                               |
| `features/storage/`   | `createData`、`hashBytes`                                                                        | 应用私有逻辑卷、文件 CRUD、容量、临时文件、受限 SQLite；A6P 有对象参数 KV 覆盖                                     |
| `features/http/`      | `createNetwork`、`createFalconTransport`、`createDataDownloadStore`                              | 精确来源请求、下载/上传、WebSocket、资源更新                                                                       |
| `features/network/` | `request`、`createTcpSocket`、`createUdpSocket`、`createTlsSocket`、`createWebSocket` | [原生客户端](native-network.md)：流式 HTTPS、TCP/UDP、TLS、mTLS、WSS 与 OpenSSL 常用接口；独立于纯 JS http |
| `features/camera/`    | `createCamera`                                                                                   | 相机端口的权限/取消/销毁外观；没有端口时报 `ENOTSUP`                                                               |
| `features/media/`     | `createMedia`                                                                                    | 键盘、扫描、音视频、录音、剪贴板、提示音、电量/网络事件                                                            |
| `features/power/`     | `createPower`                                                                                    | 只返回 0–100 的显式电量读取                                                                                        |
| `features/benchmark/` | `createBenchmark`                                                                                | 空白、内存、显式提交三种回调间隔采样                                                                               |
| `features/os/`        | Linux OS 接口                                                                                    | 系统常量、网络接口、用户信息、进程优先级、架构、并行度、系统信息、内存、负载和目录；尚未实现 Node.js OS 的全部接口 |
| `features/pm/`        | `createPermissions`                                                                              | 权限状态、策略查询、申请与审计；纯 JS；未经服务端信任的调用身份按 EACCES 拒绝                                      |

每个目录的 `universal/` 是实现；`<target>/` 只在该目标需要覆盖时存在。CLI native 依赖由 `features/<feature>/feature.json` 显式声明；不要在 CLI 内维护平行功能白名单或按目录/目标猜测原生依赖。目标原生库由 `make`/`generate` 处理。
