# docs.posc.net 契约核对与 SDK 落地

调查日期：2026-12-20（Asia/Shanghai）。匿名访问首页返回 HTTP 401；本轮使用操作方提供的会话访问指定 HTTPS 主机，首页及侧栏 122 个唯一页面最终均返回 HTTP 200，共 123 页。抓取采用手动重定向模式，不向其他主机转发凭据。连接重置和超时按同一路径重试后已补齐。该数量表示导航页面的访问覆盖，不是下载附件、站点所有未链接页面或全部示例的审计覆盖。

站点没有为这些部署页面提供可直接确认的 Git commit。核对时保留页面 SHA-256；局部正文和访问元数据仅放在已忽略的 `build/community-fusion/docs-site/pages.json`。不镜像正文或下载包进源码，不保存 Cookie。站点 [关于页](https://docs.posc.net/aboutfile) 说明原文来自 WalOS HaaS UI，并加入工程实践和脱敏示例；它不是所有设备固件的同一份契约。ls-jl 的 haasui-docs 是相关公开来源，但未证明该仓库修订恰好等于本次线上部署。

## 各栏目融合去向

以下为本轮作者整理的采用决策，不复制站点正文、组件或构建脚本。

| 已访问范围 | SDK 中的处理 | 不扩大的边界 |
|---|---|---|
| 首页、必读、介绍、关于、演示、支持与 FAQ | 将私有数据目录、页面注册、原生库名、构建身份、字体限制纳入开发约束 | 宣传页、捐助、图片和演示不成为 SDK 依赖 |
| `/quick/*` | 保留现有 `dictpen-lib build` 的独立 staging、显式目标与本地 Falcon 编译器选择；核对 CLI 启动语法 | 不替用户全局安装环境、上传或执行安装命令 |
| `/app/life`、`/app/global`、事件与页面模块 | 沿用 `createFalconApp`、页面资源归属、卸载取消和精确回调退订 | 页面和 Provider 不假定共享闭包或持久 globalThis；`onHide` 不等于销毁 |
| `/app/keyboard` | 保留 UUID/generation、0ms timer 离开 native signal 栈、先关输入法再结算业务 Promise | 文档里的同步业务方法调用仍在同一回调栈，不能靠换个函数名解决 native 重入 |
| `/app/ui/*`、`/app/pic`、CSS 与触控事件 | UI 消费项目使用 vw/vh、百分比、flex；菜单左右分布，图片图标有明确名称，空间充足时配文字 | SDK 本轮未添加页面或图片资产，不引入 emoji 图标；不把浏览器 DOM/canvas 特性当固件必备 |
| 模拟器、mock 与调试章节 | 浏览器/模拟器结果单独记录；日志、真实画面、触控、听音分别验收 | 不把 mock 成功或透明截图当作真机验收 |
| 容器全局、JSAPI 调用、native 扩展、ABI 与包内库章节 | 以模块名/导出/参数/返回/CPU/libc/loader/QuickJS 配置分别核对，继续显式注入可选模块 | 不复制头文件、native 库或切换宿主，不猜测模块别名 |
| 文件、KV、SQLite、zip 与标准加密 API 文档 | 记录独立协议差异；现有 data 私有卷和 KV 保持原契约，二进制使用精确字节窗口 | 不把 `fs` 当 Node fs，不把文本读取冒充二进制，不把数据库 BLOB string 冒充原始字节 |
| nav、pages、am、pm、updater 与系统环境 | 用作包布局、服务作用域、生命周期的核对背景 | OS/预置包/系统更新不纳入零侵入通用库；不因存在方法名就执行安装、升级、进程控制 |
| `/practice/build`、`multi-device`、开发规范、功能清单 | 保留单一版本源、显式目标、逐目标隔离和失败不覆盖旧包；构建输出只在 Git 忽略目录 | 不采纳自动选首个 gcc、按 SoC 猜 ABI、全局回写版本或直接推主分支 |
| i18n、组件库、浮动菜单、持久化、自适应与教程 | 采用“状态先入内存、聚合后写盘”、尺寸注入和未知能力显式处理的方法 | 业务组件、语言包、设计基准和存储迁移不直接搬进通用 SDK |
| `/practice/jsapi/*` | FileSystem、Database、Wifi 分别登记下表中的外部模块契约 | 不新增默认文件管理器、单例数据库桥或系统网络控制；避免文档 API 与实际固件混淆 |
| `/practice/system-media/*` 六页 | 落地纯函数 `encodeSystemMediaKey` / `decodeSystemMediaKey`；整理来源、会话、曲目、位置的校验要求 | 没有新增系统媒体 transport、Provider 注册或服务 URI 默认值，不声明后台播放已可用 |
| PStore 五页 | 市场集成是独立应用发布层；凭据、签名/验签材料和发行配置不进入通用库 | 未复制授权实现、密钥示例或市场业务流程，不提供平台保护绕过 |
| 六个开源案例、性能、内存与测试章节 | 采用资源清理和扁平布局的评审方法，性能指标继续区分采样、引擎读回和实际呈现 | 不执行 monkey 测试，不改固件宏，不把参考设备耗时或兼容矩阵推广到其他型号 |

## 三类容易混用的模块

| 来源 | 文档声明 | SDK 决策 |
|---|---|---|
| [原厂 storage](https://docs.posc.net/jsapi/system/file_crypto/storage-kv) | `getStorage(key)` / `setStorage(key,value)` 是异步接口；setter 成功值为 0 | 与对象参数桥、OpenFalcon 同步 `getItem/setItem` 分开。暂不按名称自动探测/调用多个候选接口 |
| [原厂 fs](https://docs.posc.net/jsapi/system/file_crypto/fs) | 应用 data 路径范围、`readFile` 文本；示例同时出现绝对系统路径 | 不能据示例扩大可访问范围；当前 SDK 私有逻辑卷不直接暴露物理路径 |
| [实践 FileSystem](https://docs.posc.net/practice/jsapi/filesystem) | Promise API、文本 read/write、用户分区约束；write 有临时文件/fsync/rename 路径，也有直接写回退 | 与原厂 fs 不是同一接口；不对所有 write 承诺原子/掉电持久性。符号链接与路径范围需 native 层保证，字符串前缀检查不足 |
| [实践 Database](https://docs.posc.net/practice/jsapi/database) | 单例连接、后一次 open 会关旧连接、query/exec 不支持参数绑定 | 不能自动接到 SDK 现有受限 SQLite 参数化端口；页面不各自 open；错误不当作空行集 |
| [实践 Wifi](https://docs.posc.net/practice/jsapi/wifi) | 同步 `{code,output}`，socket 等待约 300ms；enable 成功只是接受命令 | 不在 UI 高频轮询，不把其同步调用套 Promise 后称非阻塞；实际联网需另查状态，不记录密码 |

## 必须保留的冲突决策

1. **布局**：[自适应章节](https://docs.posc.net/app/css/css-screen) 推荐过设计稿 px + viewport，[实践自适应](https://docs.posc.net/practice/ui/adaptive) 也包含固定设计基准和浏览器 fallback；本任务明确要求 vw/vh，优先遵从。保留“逻辑布局尺寸与 framebuffer 分离”的事实，不移植 960×266 等默认画布，不复制 `100wh` 一类示例拼写。
2. **设备参数**：[多机型页面](https://docs.posc.net/practice/multi-device) 的 29 项设备/四类工具链仅为调查线索。按真实 ELF、libc/loader、符号版本和固件设备库决定构建，不从产品名或 SoC 自动选择 ABI。表格不是 SDK 的验证矩阵。
3. **appid**：[必读](https://docs.posc.net/must-read) 写 12 位 80 开头，系统媒体章节写 16 位。现有包工具保持其既有规则；纯媒体身份 codec 不嵌入 appid，也不产生默认系统服务 ID。真正适配前通过目标固件证据确认，不自动改包身份。
4. **存储与重装**：必读称覆盖安装保留 data，用户对当前 X7 Pro 明确说明卸载/重装会清数据。本次不安装或重装。未来任何数据迁移先退出应用并在 PC 留备份，不能以站点说明代替现场回滚保证。
5. **IME**：文档要求不在回调内关闭，却给出从回调直接调用同步 `applyText()` 再关闭的示例。函数间同步调用没有离开 signal 栈；当前 SDK 的 0ms timer、UUID、先关闭后交付异步结果保持不变。
6. **跨页状态**：持久化章节提出 globalThis 共享，Provider 章节明确另一个 JS 上下文。本地 SDK 不以模块单例或全局变量承诺跨上下文一致性；需要应用持久化与真实 IPC。同进程不代表同一个 JSContext。
7. **构建**：文档示例自动找首个 gcc、清空 dist、回写版本、直接提交主分支。当前 SDK 继续明确工具链、隔离 staging、成功后发布与原包保留；本次不提交、不推送，不执行站点 shell 命令。

这些冲突在本轮通过保留已有契约和不执行依赖未知事实的设备操作解决，没有为当前设备填入猜测值。后续若需要新 native adapter、安装或默认设备 profile，须补足证据；无法判断时通过工具询问。

## 本轮落地：sp1 身份 codec

```ts
import { encodeSystemMediaKey, decodeSystemMediaKey } from 'dictpen-lib/media'

const key = encodeSystemMediaKey({
  albumKey: 'current-session', source: 'my_app', trackId: 'track~1', position: 0
})
const identity = decodeSystemMediaKey(key)
// identity 为新对象或 null；真正控制前仍须独立查询并匹配当前系统媒体。
```

依据 [媒体架构契约](https://docs.posc.net/practice/system-media/) 的五段 `sp1~albumKey~source~trackId~position` 事实独立实现。三个文本段分别 URI 编码，额外转义 `~`；不接受空值、控制字符、未配对代理项或隐式类型转换。position 必须是非负安全整数，编码拒绝负零；解码拒绝负数、非规范十进制、非法百分号/UTF-8 和外来版本。SDK 的编码长度上限为 4,096 个字符，这是 SDK 防护预算，不是固件承诺。

编码非法输入抛 EINVAL；解码不可信返回时返回 null。没有 I/O、计时器、服务连接或全局状态。不复制站点实现，也不自动判断媒体所有权。真正 Provider 还需校验当前来源、albumKey、曲目 ID、队列位置与 generation，不能只判断 key 能解析；卡片歌词、800ms 节流和导航去重仍由实际应用独立实现。

## 可复核快照

这些 SHA-256 对应本轮取得的 HTML 字节；站点更新、导航或构建资源变化会使它改变。哈希不是固件兼容证明。

| 页面 | SHA-256 |
|---|---|
| `/must-read` | `92ab62b0f88aa9ae575123b4379f671e47f2af0121e078efef4a5b88b8542985` |
| `/app/keyboard` | `94a6e236188fb23b366c5ccbfc81f728508a2dbb43d6fe1c5bc109c58a32795a` |
| `/practice/build` | `9ede7df3b5688892680303d39ae89455141f5762d132b400e44e84599ee6c0d1` |
| `/practice/multi-device` | `5524099ed75d38f9f67d2a840f4126da3915c36e5263729651a6488608ee479a` |
| `/practice/jsapi/filesystem` | `69582a6ad536dd178dae53e18c142f9e55c792f2519a2916d72f0c67b267ef37` |
| `/practice/jsapi/database` | `ade68b3dd2e13197f3e0e9f854f1859bd64b6a190cefee282f22581813bfc405` |
| `/practice/system-media/` | `86ca223363ef43726431b5bad584263f01fce33ea187d21d0edb5818b7bdb961` |

本页资料核对阶段只做纯协议和开发流程核对，四项媒体身份测试先 RED 后 GREEN；没有调用设备 API、安装 AMR 或验证后台播放。后续验证见[集成交接](handoff-main.md)。公开列出的 7 个页面 SHA-256 已与本地缓存逐项核对一致。
