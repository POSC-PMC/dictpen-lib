# panderQWQ：词典笔网络和运行时证据（2026-12-21）

核对目的是为同一份业务源码区分网络传输、应用协议和宿主入口。通过 [GitHub 公开仓库接口](https://api.github.com/users/panderQWQ/repos?type=owner&per_page=100&page=1&sort=full_name) 按所有者查询，4 项，无下一页。均取 `main` 当时的提交并核对递归树，4 棵树均未截断。下表链接固定到该修订，树项数含目录。只定向阅读文本，不是逐文件审计或实机验收。

| 仓库及固定修订 | 树项 | 用途和许可边界 |
|---|---:|---|
| [pen-dsh-gateway](https://github.com/panderQWQ/pen-dsh-gateway/tree/fa3e967614d6f0da5a68c054b7ce9a94b91126da) | 6 | 电脑端 HTTP 网关，不是笔端网络驱动。[MIT](https://github.com/panderQWQ/pen-dsh-gateway/blob/fa3e967614d6f0da5a68c054b7ce9a94b91126da/LICENSE) |
| [mindustry-youdao-x7](https://github.com/panderQWQ/mindustry-youdao-x7/tree/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1) | 28 | X7 的 JVM 启动器、GLES 与服务器示例。[项目声明 GPL-3.0](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/README.md#L78-L82) |
| [rwx-youdao-x7](https://github.com/panderQWQ/rwx-youdao-x7/tree/f35aec870791c1db69f748b76051b35fd97e9519) | 2581 | X7 的 OpenFalcon 原生宿主。未见根许可；[rwx_full 内为 AGPL v3 文本](https://github.com/panderQWQ/rwx-youdao-x7/blob/f35aec870791c1db69f748b76051b35fd97e9519/rwx_full/LICENSE#L1-L6)，不推及全部移植文件 |
| [twrp-h08-build](https://github.com/panderQWQ/twrp-h08-build/blob/7ee34e895e70bc1894a1beaa74a311f6d1fcc1c0/.github/workflows/build.yml#L1-L19) | 3 | 工作流指向 H08 ASR dove 手表恢复镜像，未见词典笔依据或根许可，不纳入构建目标 |

## 长轮询：避免空闲时误报断网

[网关的 `/watch` 实现](https://github.com/panderQWQ/pen-dsh-gateway/blob/fa3e967614d6f0da5a68c054b7ce9a94b91126da/index.js#L855-L900) 将等待参数按秒解释，默认 12 秒，限定到 1–25 秒。约每 400 ms **在服务器内部**检查，结束后还会读历史。笔端不需要每 400 ms 发请求。只比较 `updatedAt` 会漏掉时间戳未变化的新事件；网关还比较 `sinceSeq`，返回 `maxSeq`、`changed`、`updatedAt` 与 `waitedMs`。

对照 [SDK 网络接口](../features/http/universal/network.ts)，当前单次默认超时 10 秒，早于网关默认等待结束。建议在应用层按请求显式传 `timeoutMs`（例如等待 12 秒时给 30 秒，按实际网络余量调整），不全局延长所有请求。Falcon 宿主的秒/毫秒单位要单独核实，不能把业务参数直接当成传输层参数。

验收用例：空闲返回 `ok:true, changed:false` 是正常响应；HTTP 200 也可能含 `ok:false`。即使时间戳不变也处理递增序号；`maxSeq:-1` 不覆盖已确认序号。按会话保存内存游标，只在数据成功消费后推进。切页后忽略迟到响应，避免并发轮询和频繁写盘。以上是消费建议，不是 SDK 已内置该网关。

## TLS：区分客户程序、服务器和固件

[反馈上传](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/shared_launcher/launcher_boot.h#L157-L172) 默认关闭，显式开启后才调用外部 curl；[运行时下载](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/shared_launcher/launcher_boot.h#L176-L220) 是另一条路径。两者使用显式 CA 文件，连接/总超时分别为 8/60 秒、10/600 秒。这些数值属于对应任务，不能直接作为 SDK 默认值。反馈开关也不等于禁止所有网络访问。

[服务器代理](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/server/tls_proxy.py#L82-L94) 设置最低 TLS 1.2，这是 Python 服务器配置，不能证明笔端有特定 TLS 库、系统根证书或 JSAPI。客户端配置 CA 也不等于公钥固定。

SDK 可采用：将连接预算限制在请求总预算内；按目标提供可信 CA 来源，校验证书链与主机名，缺信任根、域名不符、过期均应报错，不能自动退回明文。分别验 DNS、连接、握手、响应读完及取消回收。保留 SDK 的上传授权、重定向限制和下载完整性校验，不移植外部 shell 命令、共享可写证书文件或自动下载行为。

## 多机型和多框架：共享协议，隔离宿主

两份移植说明均描述 **X7** 的 960×266、AArch64、Mali-G52 样本（[Mindustry](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/README.md#L1-L13)、[RWX](https://github.com/panderQWQ/rwx-youdao-x7/blob/f35aec870791c1db69f748b76051b35fd97e9519/README.md#L1-L21)）。不是 X7 Pro，也不是两种机型的独立验证。不要把该尺寸、触控方向或 GPU 能力写成 SDK 默认配置。

[启动器包布局](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/tools/build_amr_launcher.py#L16-L23) 使用 `of_game/bin/game_arm64`；[manifest](https://github.com/panderQWQ/mindustry-youdao-x7/blob/5e0c9569ab9a49f0f6e7e6bb8f72e2c907a12ab1/tools/build_amr_launcher.py#L57-L72) 指定 `native-game-v1`、`minApiLevel:3` 及 GLES2、多点触控、沉浸和运行时能力。这是该包声明，不是所有 OpenFalcon 应用的最低要求。[RWX 事件循环](https://github.com/panderQWQ/rwx-youdao-x7/blob/f35aec870791c1db69f748b76051b35fd97e9519/tools/jvmhost/src/jvmhost.c#L247-L276) 分开发送触控阶段、槽位和坐标，显式传宽、高、行跨度，在退出事件后停止绘制。

现有[双框架构建器](multi-framework-build.md)的 OpenFalcon 业务入口是 `of_app` 源码或 BC5。`.amr` 后缀相同不表示可混用。未来若支持原生运行时，应单独定义构建器和验包规则，按目标核实 ELF、加载器、libc、宿主 API 和能力，再验证可见画面及输入。此轮未增加该构建器，未复制上游源码、资源或配置，未接触设备。
