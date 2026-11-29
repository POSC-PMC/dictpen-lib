# 团队功能表：接口、边界与验收

这是一份需求对照表，不是 X7P 支持清单。**54 条 SDK 需求，另列 2 条原则和 2 条 PM 事项。** A11 与 A37 都叫“音频播放”：前者检验能否实际播放和停止，后者另验本地/在线音源及状态回调。A12 是空行，不占编号；PM 的 D4、D5 始终作为 C 列条目的原备注，不归入同一行的 A 列需求。

[机器可读矩阵](../spec/features.json)是逐项验收记录。用 `cell` 定位一行：`text`/`noteCell`/`note` 是原文与备注（空白为 `""`）；`api` 只收已有 JS 入口，`detail` 写明没有做到的部分；`backend`、`permission`、`disk`、`acceptance` 分别说明所需后端、权限边界、磁盘影响和如何判定结果。`acceptance` 是待执行的用例，不是结果。下表的“—”在原备注栏表示空单元格，在接口栏表示 SDK 不提供该入口。

## 怎样读状态

- `code`（有代码）：在所列边界内已有实现，可能仍需一个真实的宿主方法；`partial`（部分）：已有包装或部分功能，尚缺后端或原需求中的语义；`gap`（缺口）：没有对应入口。`policy` 和 `external` 分别是原则与 PM 另项，不能计为 SDK 功能。
- **设备验证独立计数。** `x7p: unverified` 表示没有该行经复核的 X7P 验收；`not-applicable` 用于原则和 PM。主机单测、测试替身、方法探测、接口声明、构建/验包、其他型号的数据都不能把状态改成 `verified`。只有负责人复核该行完整的 X7P 运行证据后才能变更；证据字段和移植流程见[移植协议](porting.md)。基础原生挑战只验证随包加载链。
- `sdk` 是 `createPenSDK()` 或 `createFalconSDK(...)` 的实例。`page` 是 `sdk.page.scope()` 的返回值；`viewport` 是 `sdk.layout.viewport(...)` 的返回值；`errors` 是 `packages/sdk/errors.js` 的导出。`media`、`data`、`network` 分别指对应 `createMedia`、`createData`、`createNetwork` 实例，挂载后从 `sdk.media` 等访问。`power` 是独立的 `createPower(nativeModule)` 包装，见[只读电量后端](power.md)。调用前按具体方法探测，不能把“函数存在”当作“宿主已绑定”，也不能把“已绑定”当作“用户已授权”。

## 已确认的交付边界

X7P 已在同一应用包内验证原生挑战、只读电量、空白/内存采样和一次显式 KV 提交读回，见[四页验收证据](../evidence/x7p/acceptance.md)。例如 A43 的百分比子项已验证，而低电提醒和退订未验证，因此 A43 整行仍为 `unverified`。

摄像头、识字结果、录音、通道路由、剪贴板等接口可以用注入端口做主机契约测试；只有目标固件的真实数据、设备行为和拒权路径才能证明硬件可用。应用私有文件卷不是系统 `fs`，卷容量不是物理盘容量。文件读写、保存录音等显式 I/O 与内存中的输入、事件、进度回调分开；宿主或操作系统缓存行为不在“SDK 热路径不主动触盘”的承诺内。

更新分两条：**本应用的非可执行资源**可在内存按摘要增量暂存、校验、激活，或回退至上一槽；**完整应用/SDK 包**只交接已认证的描述，不由 SDK 下载、自行安装或卸载。A 系列现有库本次不借用；原表 B7 保持原文。全局访问控制与应用安装管理归独立 PM 项目。

## 查表

每行的权限、磁盘、后端和具体通过条件见 JSON 的同一单元格；这里按原表顺序列出入口和实现边界。


### 原则

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| A1 | 只做可在任意词典笔上运行的通用组件，不依赖任何与系统强相关的组件．权限管理相关另开项目． | — | `sdk.supports` | 原则：公共层与机型后端分离；通用是设计目标，不是所有笔均支持全部方法。全局权限管理另项。 |
| A2 | API 标准争取对标 NodeJS． | — | `data.readFile`、`data.writeFile` | 原则：采用 Node 风格命名、Promise 和错误码；不声称兼容 Node 运行时、路径或全部重载。 |

### SDK · 基础能力

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| A4 | 摄像头调用 | — | `media.camera.capture` | 部分：一次拍摄返回限长 JPEG/PNG 字节；已有授权、超时、独占包装，未绑定 X7P 摄像头驱动。 |
| A5 | 扫描文字 | — | `media.scanner.subscribe` | 部分：订阅识别后的文本、可退订；不是 OCR 引擎，不代表能从原始帧识字。 |
| A6 | fs | — | `data.readFile`、`data.writeFile`、`data.mkdir`、`data.readdir`、`data.stat`、`data.rm` | 部分：应用私有逻辑文件系统，不是原生 POSIX 路径或完整 Node fs。 |
| A7 | http/https/websocket | 这个a系列我有现成的 | `network.request`、`network.connectWebSocket` | 部分：HTTP/HTTPS 请求与 WebSocket 独立适配。Falcon 读取明确的 statusCode、headers、data，不从裸字节推断状态、Range 或 WebSocket；不使用 B7 的 A 系列库。 |
| A8 | sqlite | — | `data.openDatabase` | 部分：结构化建表、参数绑定与增删改查；不是任意 SQL。具名持久库须有隔离后端。 |
| A9 | 键盘 | — | `media.keyboard.open` | 有代码：打开宿主编辑器并返回一次输入会话；不注入系统按键。 |
| A10 | 视频播放 | — | `media.video.open` | 部分：本地视频按矩形打开，句柄显式 start/close；暂停需可选方法。未实测解码格式或帧率。 |
| A11 | 音频播放 | — | `media.audio.play` | 有代码：原表首个播放项：启动媒体会话并可关闭。MPP 限本地 MP3；不以调用返回代替实际发声。 |

### SDK · 机型、布局与文件

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| A13 | 机型Profile配置 | 不同机型屏幕、摄像头、ABI、系统能力配置 | `sdk.device.info`、`sdk.supports` | 部分：X7P 有独立 profile；运行时报告已知机型、Falcon/API、屏幕。未知固件参数/摄像头配置不推断。 |
| A14 | UI比例适配 | 不同屏幕尺寸下布局、字号、间距、图片比例自动适配 | `sdk.layout.viewport`、`viewport.toScreen`、`viewport.fromScreen` | 部分：等比居中；字号、间距、图片需页面实际采用 scale，不自动改写组件样式。 |
| A15 | 屏幕方向适配 | 横屏/竖屏切换，布局不拉伸、不闪烁 | `sdk.layout.viewport` | 部分：尺寸变化时可重建等比布局并取得 orientation；不强制旋屏，也无无闪烁实机证据。 |
| A16 | 触控坐标转换 | 逻辑坐标、物理坐标、旋转后坐标转换 | `viewport.toScreen`、`viewport.fromScreen`、`viewport.toRaw` | 有代码：逻辑↔屏幕与屏幕到已标定原始坐标；不注入触摸事件。 |
| A17 | 文件读写 | 创建、读取、写入、追加、删除、重命名文件 | `data.writeFile`、`data.readFile`、`data.appendFile`、`data.rename`、`data.rm` | 有代码：文本和字节创建、读写、追加、重命名和删除。 |
| A18 | 目录管理 | 目录创建、遍历、查询文件列表 | `data.mkdir`、`data.readdir`、`data.exists`、`data.stat` | 有代码：创建目录、普通/递归枚举与存在性判断。 |
| A19 | 文件信息查询 | 获取文件大小、路径、修改时间、MD5/SHA256 | `data.stat`、`data.checksum`、`data.verify` | 有代码：返回逻辑路径、字节数、毫秒 mtime、类型；支持 MD5 和 SHA-256，摘要不是签名。 |
| A20 | 临时文件管理 | 临时文件创建、过期清理、会话缓存回收 | `data.createTempFile`、`data.purgeExpired`、`data.cleanupSession` | 有代码：临时名称、TTL、会话归属；需调用清理，不保证崩溃时立即回收。 |
| A21 | 存储容量检查 | 写入前检查剩余空间，空间不足时提示 | `data.capacity`、`data.writeFile` | 部分：写入校验卷配额；物理盘采样可选，不用逻辑数代替。空间不足返回 ENOSPC，提示交给应用。 |

### SDK · 传输、输入与网络

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| A22 | 文件上传任务 | 支持文件上传、进度回调、失败重试 | `network.upload`、`data.readFile` | 部分：从私有卷显式取字节再上传；任务报告进度并有限重试，不把本地路径交给远端。 |
| A23 | 断点续传 | 大文件断点续传、暂停、恢复、取消 | `network.download`、`network.upload` | 部分：句柄可暂停、恢复、取消；按确认偏移续传，仅限实例生命周期与字节上限，不是跨重启大文件续传。 |
| A24 | 上传任务队列 | 多任务排队、任务优先级、旧任务失效处理 | `network.upload` | 有代码：队列按优先级、同级 FIFO、TTL 和并发上限调度；已取消任务不会复活。 |
| A25 | 上传结果校验 | 上传完成后返回路径、大小、校验值 | `network.upload` | 有代码：最终回执必须含安全相对路径、正确大小和与本地一致的 SHA-256，不在设备生成该路径。 |
| A26 | 文件下载任务 | 支持下载、进度回调、超时控制、失败重试 | `network.download` | 部分：下载到有界内存；有进度、超时和有限重试，不会自行写入用户文件。 |
| A27 | 下载临时目录 | 下载文件先放tmp，校验后迁移到data目录 | `network.saveDownload`、`data.createTempFile`、`data.promoteTemp`、`data.saveVerified` | 有代码：仅显式保存时写临时、重读校验、排他迁移；可用 createDataDownloadStore 连接私有卷。data.saveVerified 另提供按摘要获取、暂存与迁移。 |
| A28 | 安装包校验 | 安装包MD5/SHA256校验，损坏自动重下 | `data.verify`、`network.download`、`network.getInstallHandoff`、`data.saveVerified` | 部分：私有卷验 MD5/SHA-256；下载按 SHA-256 与预算重试。整包描述只交接，不自动获取或安装；MD5 不作信任凭据。saveVerified 仅在摘要不匹配时重新调用调用方提供的字节源。 |
| A29 | 系统输入法调用 | 唤起系统输入法，输入文本、数字、英文、中文 | `media.keyboard.open` | 部分：支持文本、中英偏好与符号；数字模式必须经配置确认，未确认则 ENOTSUP。 |
| A30 | 输入会话管理 | 统一打开、关闭、销毁输入会话，避免泄漏 | `media.keyboard.open`、`media.dispose` | 有代码：会话返回 result/close/destroy，处理超时、独占、页面关闭和迟到结果。 |
| A31 | 输入结果统一回调 | 兼容不同固件返回格式，统一结果结构 | `media.keyboard.open` | 部分：把已知字符串/对象/JSON 结果归一为 confirmed+text 或 cancelled；未识别的固件变体不推断。 |
| A32 | 输入参数配置 | 初始文本、占位符、最大长度、键盘类型 | `media.keyboard.open` | 有代码：支持 initialText、placeholder、maxLength、keyboardType，检查类型与范围；数字需机型明确支持。 |
| A33 | 请求超时与重试 | 超时控制、有限重试、弱网队列处理 | `network.request`、`network.download`、`network.upload` | 有代码：GET 有超时和有限重试，POST 不重放；文件任务可排离线队列并过期。 |
| A34 | 请求头统一管理 | 认证头、Token、设备信息统一注入 | `network.request` | 有代码：headersFor 按校验过的 origin 注入可信头；不主动采集设备身份或生成 Token。 |
| A35 | 网络状态监听 | 监听网络变化，离线/在线状态回调 | `network.onNetworkChange`、`media.network.onChange` | 部分：network 域订阅注入的在线/离线源；media 域可订阅 Wi-Fi 连接/断开。可退订，无源不伪造状态；Wi-Fi 连接不等于外网可达。 |
| A36 | 下载与上传请求 | 统一文件类网络任务封装 | `network.download`、`network.upload`、`network.saveDownload` | 有代码：上下行共享任务模型；上传输入字节，下载成功后可显式保存，不开放任意系统路径。 |

### SDK · 媒体、系统状态与时间

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| A37 | 音频播放 | 播放本地/在线音频，状态回调 | `media.audio.play`、`media.audio.onState` | 部分：原表第二个播放项另验本地、在线和状态。smta 可尝试 HTTP(S)，MPP 仅本地 MP3；不制造状态。 |
| A38 | 录音能力 | 录音、权限校验、格式适配、文件输出 | `media.recorder.start` | 部分：授权后启动有时间上限的录音；显式 stop 核验格式/文件名，cancel/卸载不提交。仅有适配包装。 |
| A39 | 音频通道切换 | 外放/耳机通道切换 | `media.audio.setOutput` | 部分：限定 speaker/headphones；没有可信通道切换后端不能声称已切换。 |
| A40 | 剪贴板 | 复制文本、粘贴文本 | `media.clipboard.readText`、`media.clipboard.writeText` | 部分：有限长度文本读写，两个方向独立探测；未确认该固件剪贴板后端。 |
| A41 | 系统提示音 | 提示音、确认音、错误音 | `media.tones.play` | 部分：notice/confirm/error 映射到预配置本地 MP3，不代表系统全局提示音库存在。 |
| A42 | 时间工具 | 本地时间、格式化、定时器、倒计时 | `sdk.time.now`、`sdk.time.iso`、`page.after` | 部分：epoch 毫秒、UTC ISO 与可取消延时；没有本地时区格式化和独立倒计时 API。 |
| A43 | 电量状态 | 获取电量、低电提醒 | `power.readPercent`、`media.battery.get`、`media.battery.onLow` | 部分：X7P 随包后端可显式读取百分比，不提供充电状态或低电提醒。后两项需另有真实 power 绑定，不使用固定示例数值。 |
| A44 | 存储状态 | 磁盘容量不足监听 | `data.watchLowSpace`、`data.capacity` | 部分：卷/盘阈值分开；卷写入或查询可触发，物理盘必须有真实订阅，不等于卷配额。 |

### SDK · 生命周期、可靠性、授权与更新

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| A45 | onShow / onHide | 页面显示、隐藏统一回调 | `sdk.page.scope`、`page.on`、`page.emit` | 有代码：宿主显式转发 show/hide；同态事件不重复派发，可退订。 |
| A46 | onUnload | 页面销毁时释放资源 | `page.emit`、`page.on`、`page.dispose` | 有代码：unload 触发一次销毁及逆序清理；hide 不等于卸载。 |
| A47 | 资源自动回收 | 定时器、网络、音频、输入会话自动释放 | `page.own`、`page.guard`、`page.after`、`page.dispose`、`network.close`、`media.dispose` | 部分：已登记的释放函数和计时器自动回收，迟到回调被抑制；不追踪未登记的任意宿主资源。 |
| A48 | 统一错误码 | 所有能力返回统一错误码与错误信息 | `errors.SDKError` | 有代码：各域共用 SDKError.code 和稳定错误码，不依赖私有消息或本地化文本判断。 |
| A49 | 降级机制 | 能力不支持、文件损坏、网络异常时降级 | `sdk.supports`、`data.verify`、`network.download` | 部分：可事前探测、阻止坏摘要发布、有限重试；应用负责禁用入口或展示提示，不返回假成功。 |
| A50 | 并发控制 | 重复调用幂等处理，旧任务回调失效 | `page.guard`、`page.dispose`、`sdk.kv.flush`、`network.upload` | 部分：已有防迟到、幂等销毁、并发提交及重复上传会话防护；并非所有业务写天然幂等。 |
| A51 | 崩溃保护 | JS/Native异常捕获，不闪退 | `sdk.native.challenge`、`page.dispose` | 部分：同步宿主异常可转 EIO，清理回调异常可隔离；不能保证从原生段错误、OOM 或进程被杀恢复。 |
| A52 | 日志脱敏 | 敏感参数不打日志 | `sdk.diagnostics.record`、`sdk.diagnostics.snapshot` | 有代码：仅记录白名单码，内存缓冲限 32 项；不采集任意消息、URL 或输入，不控制第三方日志。 |
| A53 | 权限最小化 | 只申请必要权限，禁止过度权限 | `sdk.supports`、`data.supports`、`network.request` | 部分：按方法选后端、限定私有卷与网络来源；探测不等于获准，无系统权限管理器。 |
| A54 | 用户数据授权 | 用户数据上传前显式授权 | `network.upload`、`network.request`、`network.connectWebSocket` | 有代码：上传、POST、WS 发送要求用途并通过 authorizeUpload；面向用户的确认 UI 由调用方提供。 |
| A55 | OTA更新检测 | 检测SDK/应用更新 | `network.checkUpdate`、`network.getInstallHandoff` | 有代码：仅接受本应用固定 HTTPS 受信清单，分别比较资源/应用/SDK 版本；整包只交接描述。 |
| A56 | 增量更新 | 支持补丁包、增量下载 | `network.stageUpdate`、`network.activateUpdate`、`network.readAsset`、`network.getInstallHandoff` | 部分：按已确认的范围，复用同摘要资源，只取变化的被动资源；不是二进制差分或可执行补丁，整包只交接。 |
| A57 | 版本降级 | 新版本异常时可回退旧版本 | `network.rollbackUpdate`、`network.readAsset`、`network.getInstallHandoff` | 部分：只回退同实例上一已激活资源版本，不跨重启、不回退固件或二进制；整包走外部交接。 |
| A58 | 能力检测 | 检测当前设备是否支持OCR、语音、输入法、文件等模块能力 | `sdk.supports`、`data.supports`、`media.supports`、`network.supports` | 部分：逐具体方法判断绑定；函数存在、探测为真、已授权和真机验收是不同的事。 |

### PM · 权限管理另项

| 单元格 | 需求原文 | 原备注 | 已有入口 | 实现边界（不代表实机） |
|---|---|---|---|---|
| C4 | 文件访问控制 | 完整控制需要ko | — | PM 另项：归 PM；私有卷路径约束不是全局文件访问控制。D4 是原备注，不是应安装内核模块的结论。 |
| C5 | miniapp install/uninstall控制 | 比较简单 | — | PM 另项：归 PM；可交接受信整包描述，SDK 没有安装/卸载入口。D5 不是验证证据。 |

## 离线核对

从项目根目录运行 `node --test tests/features.test.mjs`。测试校验原行号、含备注的原文指纹、中文索引、确切运行时方法与真机证据字段，不需要工作表、设备、网络或宿主服务。各域行为另见 `tests/core.test.mjs`、`tests/data.test.mjs`、`tests/media.test.mjs`、`tests/network.test.mjs`。

原文指纹只覆盖本表约定的来源单元格，不是整个工作簿的哈希。将来源元组按原则、SDK、PM 顺序排列，每项为 `[cell,text,noteCell,note]`，对紧凑 JSON 的 UTF-8 字节求 SHA-256。如果团队正式更换工作表版本，重新只读核对并复核指纹；不要为了消除失败而调整原文。
