# penosext 组织公开仓库复核与交接

2026-12-22（Asia/Shanghai） · Timeline `tree-cf8898f6570fe887` / `pen` · 对照 [12 月 20 日基线](sources-penosext-community.md)。

**12 仓均在，10 个默认分支 HEAD 未变，2 个更新。最重要的变化是 CLI 同版本换了许可和构建依赖。** Cloudpan 仍是分发索引，没有新增 X7 Pro 设备证据。miniapp 可以补充页面销毁与扫描会话的回归用例，不宜直接引入其模块。

## 计划、审查单与覆盖口径

1. [x] 以原索引及本机 `build/community-fusion/penosext/text/penosext--*` 静态缓存为起点，按 Cloudpan → miniapp → 其余仓检查。目标是识别可独立实现的契约和反例；profile 保持未知，无设备操作。
2. [x] 核对组织当前清单及每仓 `git ls-remote … HEAD`。匿名 REST 两页均限流，未将错误认作空页；改查 [GitHub 组织仓库页](https://github.com/orgs/penosext/repositories)，HTML 内嵌 `repositoryCount=12`、`pageCount=1`，12 个不同仓名与基线完全一致。以下仓名链接指向本次完整 SHA，非分支链接。
3. [x] 逐仓核对固定版本完整 Git 树，通用上游按目录和版本登记；选取定制代码、文档及配置做逐文件静态索引，再对候选契约追踪调用与反例。自动索引和人工语义审阅分列，非所有行人工通读。未将成员个人仓、站外聚合仓、私有包并入分母；原索引的 104 个成员仓仍是旧快照，未重新枚举。
4. [x] 交付范围仅本页；回滚只需撤下本页，无设备、构建或配置变更。

## 首选证据

### 1. [Cloudpan](https://github.com/penosext/Cloudpan/tree/29afcd6353f0350a8cbec53e3954884a6c6149da) · 未变

- README 定位为资源站。[repo](https://github.com/penosext/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/repo) 汇集本仓及 `lbdl0030/dictpen-rootfs`。[js/app.js:130–169](https://github.com/penosext/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/js/app.js#L130-L169) 清单拉取失败只保留本仓；每仓取一次 releases，失败转空数组，合并后按发布日期排序。站点展示的零条或合计数不等于源仓已查全。资料索引应独立记录来源、抓取状态和分页终点。
- 本次 [Releases 页](https://github.com/penosext/Cloudpan/releases) 有 8 个展开入口：simulator、PenP5、PenX7、PenX5、PenS6Pro、toolchains、cloudpan、PenA6Pro，与旧 Atom 列表一致。[PenX7 附件列表](https://github.com/penosext/Cloudpan/releases/expanded_assets/PenX7) 只有一个非自动源码下载项 `X7versionInfo.tar.gz`。未下载或拆阅；文件名、发布标签均未给出 X7 Pro 固件版本及 API 对应关系。未核其余七组附件正文或站外仓发布历史。

### 2. [miniapp](https://github.com/penosext/miniapp/tree/4e6c29215091d6c523f998beb9dd6467587480fe) · 未变

以原索引的 README、构建及 IME/Fetch 评审为基础，复查以下三个实现点。GPL 项目仅作为行为证据。

| 源码 | 观察 | 对 SDK 的意义与验收建议 |
|---|---|---|
| [JSAPI.cpp:11–38](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/JSAPI.cpp#L11-L38) | `langningchen` 显式注册 AI、IME、ScanInput、Shell、Update；属应用扩展。 | 由消费应用注入模块，按实际导出判定能力。缺失时报告 `ENOTSUP`，不在公共入口静态导入。候选词引擎与系统编辑器分开验收。 |
| [base-page.js:88–122](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/ui/src/base-page.js#L88-L122)、[卸载:169–178](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/ui/src/base-page.js#L169-L178) | 页面集中清理订阅和定时器；`sleep` 仅靠定时器 resolve，先卸载清掉计时器会留下未结算的等待。 | 保留资源登记思路。用假时钟验证等待中卸载只 reject 一次 `ECLOSED`，二次释放无副作用，重进页面后旧回调不触发。 |
| [ScanInput.cpp:21–65](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/jsapi/src/ScanInput/ScanInput.cpp#L21-L65) | 每秒轮询最近一条历史，首次只建立基准，相邻同词不报，变化时另启固定页面。线程启动在 `initialized = true` 之前，工作循环先检查该标志，存在先退出的时序可能。 | 不把历史轮询当作扫描硬件事件。若做可选会话，先初始化再接收事件；测试同词连续两次、立即停止、迟到事件及重启。明确事件 ID 与文本不同，禁止隐式导航。未运行线程复现。 |

原索引流式解析提案已有 [createUtf8Decoder](../features/http/universal/utf8.ts#L15) 和 [createSseParser](../features/http/universal/sse.ts#L28) 入口，不新增同义 API；本次未改或测试其实现。

## 两仓版本漂移

### 3. [aiot-vue-cli](https://github.com/penosext/aiot-vue-cli/tree/16f6c34250d0fbadd7c8a4db050b73592cc437dd) · [1dee7719 → 16f6c342](https://github.com/penosext/aiot-vue-cli/compare/1dee771914ed32cf9e4a522dcb14216444dcaf44...16f6c34250d0fbadd7c8a4db050b73592cc437dd)

- 补齐旧索引 README 缺口：实际是无扩展名的 [README](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/README)，仍自述 `1.0.9-bata.1`；[package.json](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/package.json) 仍为 `1.0.32`，但许可字段由旧 MIT 变为 `GPL-3.0-only`，根新增 GPLv3 文本。[附加条款](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/LICENSE-ADDITIONAL.md) 又列修改、发布、收费限制，作者明确提示与标准 GPL 冲突。不得仅凭包版本、旧 MIT 或新 SPDX 字段认定可分发。旧版已安装包的来源和许可需另验。
- [src/cli.js:108 起](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/src/cli.js#L108-L122) 的 `aiot-cli build` / `b` 是设备命令，`-q/--qjsc` 默认 false；[cli-actions/build.js:101](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/src/cli-actions/build.js#L101-L103) 条件调用预编译；开启后 [steps/qjsc.js:13–33](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/src/steps/qjsc.js#L13-L33) 仍默认 `20200705`、`bigNum=false`。默认版本不是默认开启。[库入口](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/src/index.js) 使用 Rollup；包声明 Rollup `^4.68.5`、Commander `^15.1.0`，不能直接推定与原 Node 18 环境兼容。
- 建议构建记录分别固定仓库 SHA、实际依赖锁、Node 版本、调用入口、预编译开关、QuickJS 选项及产物摘要。先独立验证依赖、JS 与字节码两条路径，再判断是否切换。已核线上固定提交及本地同 SHA 只读 checkout 的 Git 对象，不代表已在 SDK 中安装、替换或构建。

### 4. [dictpen-vm](https://github.com/penosext/dictpen-vm/tree/8af628c975ff404a689a21861f01622e2dd301df) · [c75b86e8 → 8af628c9](https://github.com/penosext/dictpen-vm/compare/c75b86e8a613627dd655d780242a3787673129b5...8af628c975ff404a689a21861f01622e2dd301df)

[scripts/dpctl.py](https://github.com/penosext/dictpen-vm/blob/8af628c975ff404a689a21861f01622e2dd301df/scripts/dpctl.py) 区分框架和独立固件包，并检查端口属主；[多项目同机使用](https://github.com/penosext/dictpen-vm/blob/8af628c975ff404a689a21861f01622e2dd301df/docs/多项目同机使用.md) 说明端口和状态目录隔离。比较页的发布前检查仍将两个真实项目并行列为未做，模拟冲突不算并行实测。可借鉴按项目隔离状态目录、在验收记录中分列模拟器版本和固件包；不能将 VM 结果提升为物理输入、显示或音频结论。

## 其余八仓：HEAD 均未变

| 仓库（固定版本） | 文档 / 实现证据 | 可融合内容或排除原因 |
|---|---|---|
| [miniapp-template](https://github.com/penosext/miniapp-template/tree/63cbf39e076efd40760d43059077e86146d2a631) | README 目标矩阵；`jsapi/src/JSAPI.cpp:31–58` 注册 `custom`，示例导出及绑定全部注释。 | 采用 UI/native 分离、逐目标校验实际导出。文件头 GPL-3.0-or-later 与根 MIT 不一致，不整体复制。 |
| [miniapp-package-template](https://github.com/penosext/miniapp-package-template/tree/9a25498de2ad2ca2e45bccac2389d66ec968d589) | `contract/example.tsp` 定义 Example；`miniapp.package.json:1–14` 声明范围 `>=1.0.0 <2.0.0`、依赖、exports 与 CMake 路径。 | 把模块名、导出、依赖和目标作为独立校验项。`supportedPlatforms: ["*"]` 非运行证明；清单路径非构建证明。README 声明 UNLICENSED。 |
| [miniapp-app-template](https://github.com/penosext/miniapp-app-template/tree/37504c81335957ef47958cb7c18e3204412ce931) | `src/app.js` 仅空 onLaunch；`miniapp.app.json:1–15` 为数值 `runtimeApi: 1`、5 个 nativePackages，README 另有包读取要求。 | 与包模板的字符串范围不同；按 manifest 种类分别解析，别直接比较字符串或默认兼容。UNLICENSED，未验证私有依赖。 |
| [apftool-rs](https://github.com/penosext/apftool-rs/tree/cb6c596945d5b46eab18be77d7d8694249299b3e) | `README.md` 与 `src/main.rs` 均为 RKFW/RKAF 工具；补核 `LICENSE` 正文为 Apache-2.0。 | 镜像工具，不是 AMR 打包器或应用端依赖。 |
| [AliOS-Things](https://github.com/penosext/AliOS-Things/tree/b723d9cb8f3cec33069f13de6b1c5381ca93cc33) | `README.md:1` 明示 Qualcomm 定制分支；`kernel/rhino/core/k_task.c` 为内核任务创建逻辑。 | 单列系统层背景，不推断 Falcon JSAPI 和 Linux 用户态 ABI。 |
| [youdao-pen-loli](https://github.com/penosext/youdao-pen-loli/tree/878dae270e59e552b22e11157a2a50b8a0e61d54) | `docs/index.md` 为安装包、使用文档与社区入口，根目录仅 docs 与 README。 | 站点说明不等价于 LoliAPP 业务源码，未沿外链取包。 |
| [YDpen-3rd-applist](https://github.com/penosext/YDpen-3rd-applist/tree/3de7a4b2397852120c253aef64f5c1fe8389e85a) | `docs/index.md` 为软件名单；`app/` 下列 PulseBox、笔上天气、计算器（LOLI）。 | 仅用于定位候选应用，不据收录推断兼容、许可或维护状态。 |
| [penosext.github.io](https://github.com/penosext/penosext.github.io/tree/d8c0f53f8dc9302fc3db9bda26675d2041644e2d) | README 与 `index.html` 标题指向 POSC 社区站，配套 css、images、js。 | 仅作为导航，不把浏览器网页逻辑当作受限宿主 API。 |

## 第二轮：逐路径复核和手工判读

以下路径均相对于各仓上面的固定提交；`{a,b}` 表示两个独立文件，按相同结论合并陈列，不代表自动展开未来新增文件。行号来自该修订。这里的“证据”是源码行为、配置声明或上游观察，不是本次执行结果。

### Cloudpan → miniapp：附件到底由谁消费

Cloudpan 的 `README.md`、`notice.md`、`CNAME` 是站点标识；`repo` 决定聚合范围；`index.html`、`css/` 是网页宿主与样式；`js/app.js` 负责加载/排序，`js/marked.min.js` 是渲染依赖；`LICENSE` 单列。更强的证据来自 **miniapp** 的 `.github/workflows/` 下五个独立工作流，均在第 11–13 行把工具链、版本资料和构建代号绑定：

| 工作流 | Cloudpan 发布路径 | 工具链声明 / 代号 |
|---|---|---|
| [build_for_x7.yml](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_x7.yml#L10-L49) | `PenX7/X7versionInfo.tar.gz` | aarch64 / glibc / x7 |
| `build_for_p5.yml` | `PenP5/versionInfo_p5.tar.gz` | aarch64 / glibc / p5 |
| `build_for_x5.yml` | `PenX5/X5versionInfo.tar.gz` | armv7-eabihf / glibc / x5 |
| `build_for_S6P.yml` | `PenS6Pro/S6PversionInfo.tar.gz` | armv7-eabihf / glibc / s6p |
| `build_for_a6p.yml` | `PenA6Pro/A6PversionInfo.tar.gz` | armv7-eabihf / uClibc / a6p |

这证明 X7 标签的**预期消费者**，不证明 X7 Pro 或固件实际 ABI。X7 工作流第 21–49 行指定 Node 18，安装依赖后直接改写 CLI 解析、Rollup 和 CMake 再执行 `tools/build.sh`；第 62 行允许无 AMR 时忽略。不能把成功的 CI 状态当作未打补丁的 CLI 构建证明。`tools/getVersionInfo.sh`、`tools/install.bat` 分属取材和安装，不是运行时 API；未执行。`jsapi/CMakeLists.txt` 属 native 链，`ui/package.json` 的 PenTool 1.2.11 指定 QuickJS 20200705、bigNum=false，CLI 为 `^1.0.32`，不是组织仓 SHA。

### miniapp 与 miniapp-template：同源实现不重复计票

| 相对路径 | 文件级结论与缺口 |
|---|---|
| `jsapi/src/AI/{AI,ConversationManager,JSAI}.{cpp,hpp}`、`{AICallback,ConversationInfo,ConversationNode,SettingsResponse}.hpp` | 会话状态、持久化、绑定和模型属于同一业务；`JSAI` 的消息与 `langningchen.d.ts` 的 `ai_stream` 不能直接推成固件事件。 |
| `jsapi/src/Database/{Database,Delete,Insert,Select,Size,Table,Update}.{cpp,hpp}`、`Includes.hpp` | 数据库、查询构造和断言封装；与扫描的读取历史、会话的写入路径一起评估。非通用存储端口，未验证 SQLite ABI 或真实数据。 |
| `jsapi/src/Exceptions/{AssertFailed,CurlError,DatabaseError,Exception,NetworkError}.hpp`、`Fetch.{cpp,hpp}`、`strUtils.{cpp,hpp}` | 异常分类、响应与字符串辅助是同源层，不是新一份独立协议证据；流解析反例见旧索引。 |
| `jsapi/src/IME/{IME,JSIME}.{cpp,hpp}`、`ScanInput/{ScanInput,JSScanInput}.{cpp,hpp}`、`ScanInput/ScanInputCallback.hpp` | 候选字、拼音切分和扫描三者需要分开模拟。上面四组共 43 个路径在两个仓的 blob 完全相同，不能由两仓同时出现推断有两次实测。 |
| `jsapi/src/JSAPI.cpp`、模板独有 `JSAPI.hpp`、应用独有 `Shell/{Shell,JSShell}.{cpp,hpp}`、`Update/JSUpdate.{cpp,hpp}` | 模板 `custom` 的示例导出均被注释；应用实际注册五项。`ui/src/@types/langningchen.d.ts:20–58` 只声明 AI、IME、ScanInput 三项；同名 `.ts` 另载业务类型。检查声明、注册、链接与加载四份证据，不据任一份自动生成可用列表。 |
| `ui/src/{app.js,base-page.js,@types/falcon.d.ts}` | 两仓三个文件分别同 blob。`base-page.js:43–65,88–104` 使用 `$falcon.on/off/trigger`、token 和 `eventMap`；模板 `知识.txt:1422–1452` 却示例 `$falcon.eventBus.on/once/emit/off`。二者不可假定别名。该文档 12–176 为 CSS、177–1182 为组件、1183 起含环境与接口说明；待用目标宿主逐项核实。 |
| `ui/src/editor/{cursor,editor,history,selection,textBuffer}.ts`、`utils/{charUtils,softKeyboardUtils,timeUtils}.ts` | 光标、撤销、选区、文本缓冲与显示宽度都是自绘编辑器语义。`editor.ts:239–240,327` 切换扫描未等待声明的 Promise，并订阅文字；`softKeyboardUtils.ts:24–65` 先导航后订阅同名事件，接受字符串或 value/text/key，未知形状变空串。回归应覆盖同步返回丢失、取消后残留监听、空串与错误形状区分，不能移植到系统 IME。 |
| `ui/src/components/{Loading,ToastMessage}.{ts,vue}`、`styles/section.less`、`pages/{about,index,misc,deviceinfo}` | 每页含同名 `.ts`、`.vue`、`.less`，分别承担状态、布局与样式。加载、提示与设备信息展示不构成硬件能力探测；状态是否在离页时复位要另验。 |
| `ui/src/pages/{ai,aiHistory,aiNav,aiSettings}`、`{fileEditor,fileManager,shell,softKeyboard,update}` | 每页同样三件套。会话、文件、终端和更新不并入公共 SDK。重点反例：`softKeyboard.ts:60,526` 初始化阶段与销毁阶段需分别检查；`update.ts:628–630,707` 有清理函数和异步周期任务，仍需验前一轮未完成时重入及卸载后回包。 |
| 两仓 `ui/{package.json,src/app.json}`；模板 `ui/src/pages/index/index.{ts,vue,less}` | 两者沿用相同 AppID，不能直接作为两个独立安装样本。模板 0.0.1 仅一页，`index.ts:67–86` 将读取失败及 JSON 解析失败统一显示为无存储；建议区分缺键、损坏和调用失败。模板声明的 `ui/app_icon.png` 不在其树内，应用仓内存在。 |

### 独立 CLI 与模板内嵌 CLI

模板 `ui/package.json:26` 是 `link:../aiot-vue-cli`；其 `aiot-vue-cli/package.json` 也写 1.0.32。以下路径针对独立仓，模板中同名文件按内嵌版本单独核对，不由版本号推定等同。

| 路径 | 手工判断 |
|---|---|
| `src/index.js:6–16`、`src/libs/rollup.config.js:292,321`、`src/steps/build.js:10–20` | 库入口仍加载当前树已不存在的 `./webpreview`，并将异步默认导出的配置函数当具名同步函数。设备步骤则直接 require 后 await。新仓 `rollup.config.js:26` 的缺失 `../rollup-plugins/vue` 引用只是注释，已排除误报。不要把 `main` 与 `bin` 视为同一路径。 |
| `src/cli.js`、`src/cli-actions/{build,create,plugin,simulator,upload,web,adb}.js` | 命令入口、设备构建、模板创建、插件、模拟、上传、Web 和设备工具分开。`web.js:14–25` 两个导出都会抛移除提示；`plugin.js:228–327` 单独校验元数据、预编译入口并创建 `.patch.zip`，不是普通 AMR。其余外部动作未运行。 |
| `src/libs/{appinfo,parser,rollup.config,rollup.config.service,share,color}.js`、`cli-libs/index.js`、`web-loaders/falcon-vue-loader/lib/{parser,template-compiler/index}.js` | 元信息、组件描述符、服务配置、共享模块表和终端输出是不同层。`rollup.config.js:226–231` 接受 `options.external`；仅表明外部依赖留给宿主，不是 native 实现。两个 loader 文件有变动，不能据此推断 Web 入口已恢复。 |
| `src/rollup-plugins/{alias,app,asset,falcon-module,falcon-vue,image}.js` | 分开核路径映射、页面入口、资源 URL、模块、组件与图片。`falcon-module.js:44–70` 放行本地路径，未处理裸模块标为 external；`$jsapi/` 的合法名才转为对象属性，非法名生成 undefined。测试要区分路径问题、缺模块与缺导出。 |
| `src/steps/qjsc.js`、`cli-libs/aiot-qjsc-tool/libs/{libs,qjsc}.js` | `qjsc.js:38–78` 按宿主、版本与 bigNum 拼路径，Darwin 再按宿主架构分目录；非 Windows 缺可执行位先尝试原地修正，再用临时副本。树中的 Linux 和 Windows 只有普通 20200705 编译器；不能从可配参数推断每个组合都有文件。未调用。 |
| `src/steps/{build,manifest,pack}.js` | `build:71–75` 同步 libs、jsworkers、assets；两份 CLI 的 `manifest:21,34–40,57–66` 都先遍历后复制图标，源文件缺失仍写图标名；干净目录中新拷入的图标可能不在证书枚举内。`pack:24–28` 遍历顶层入包。验收需对最终包交叉检查图标引用、实际条目和证书，不能只读配置。 |

### VM、独立包模板和资料仓

- `dictpen-vm/docs/`：`发布说明.md` 标为 1.5.0，与 `发布前检查.md` 的未验事项配对；`使用手册.md`、`Linux使用说明.md` 是操作前提；`固件能力盘点.md` 明示以 a6pro 为样机，不能推广；`插件模型.md` 和 `固件包开发教程.md` 说明宿主与包解耦；`界面文案规范.md`、`界面设计.md` 是桌面控制台约束；`多项目同机使用.md` 与 `疑难排查.md` 的观察需按运行环境分开记录。
- `packs/{a6pro,a7p,a7pro,x7}/{README.md,pack.toml}` 对应 `rv1106-linux-erofs`；`packs/{p5,x3s342,x6pro}` 的同名文件对应 `rockchip-linux-ext4`；`s6pro`、`x5pro` 使用 `cv18xx-linux-ext4`，`s7pro` 使用 `cv18xx-linux-erofs`。十份 TOML 均可解析，所指 rootfs 均不在同修订 Git 树中。`packs/x7/pack.toml:1–21,30–34` 明示实验性，描述 960×266、rotation 270，而 `patches/cfg.json.overrides` 用于虚拟屏归零；`touchbridge.pl` 为虚拟触摸桥，`fixup.sh`、`miniapp-wrapper.sh`、`vmstorage.c` 属 VM 环境差异，不作为实机默认值。
- `scripts/procutil.py:395,699,758–782` 分离端口归属、进程记录和匹配；`scripts/dpctl.py:393–413` 在可识别外部属主时抛错，但没有本项目记录或无法判定时会记日志后继续。故不能把端口检查当成强隔离证明。`scripts/dev/merge_to_main.py` 与 `scripts/dev/README.md` 是维护流程，不是 SDK 功能。
- `miniapp-package-template`：`miniapp.package.json` 引用的 `contract/example.tsp` 和 `native/cpp/CMakeLists.txt` 都存在；`native/cpp/src/ExampleService.{hpp,cpp}` 实现 echo，cpp:7–18 拒绝非 echo 和错误参数，另导出工厂。值得复用的是“契约 → 清单 → 工厂 → 参数失败”核验顺序，不是其私有依赖。`miniapp-app-template` 的 `src/{app.js,app.json,pages/index/index.vue}` 只有最小入口；`tests/app.test.ts:7` 仅正则匹配 onLaunch，未加载 native。
- `YDpen-3rd-applist` 的 `app/{readme.md,PulseBox/readme.md,笔上天气/readme.md,计算器（LOLI）/readme.md}` 是条目；`dev/{KillerZ,Mxzsan,eric,langningchen,lizi,luo,readme,sixi}.md` 是介绍。两资料站的 `README.md`、`docs/{CNAME,_config.yml,index.md,readme.md,安装指南.md}` 和 `youdao-pen-loli` 额外的 `docs/{兼容性检测,远程服务}.md` 均不提供业务源码。官网 `index.html`、`unlock.html`、`js/script.js`、样式及站点配置仅作网页归类。
- `apftool-rs` 的 `src/{lib,main,pack,unpack}.rs` 对应格式、命令和处理器；`tests/{advanced_tests,cli_tests,lib_tests}.rs` 是镜像夹具测试，`README.md`、`README_CN.md`、`CHANGELOG.md` 不证明应用兼容。`AliOS-Things` 以 `README.md`、`NOTICE`、`LICENSE` 及完整版本树为界，不把通用内核源码算成笔端改动。

### 版本变化逐文件补注

独立 CLI 的 33 个新增或改动路径中，28 个进入正文索引。余下 `.gitignore`、`.npmrc`、`package-lock.json`、`assets/plugin-icon.png` 只登记路径及对象变更，未分析安装环境、锁树或像素；`cli-libs/vue/packages/weex-template-compiler/build.js` 另查 [差异](https://github.com/penosext/aiot-vue-cli/compare/1dee771914ed32cf9e4a522dcb14216444dcaf44...16f6c34250d0fbadd7c8a4db050b73592cc437dd.diff)：第 4443、4481 行附近改用独立 `acorn-walk` 和 `ecmaVersion: 2020`，不是 QuickJS 版本证据。旧版移除 24 个路径，含 `src/webpreview/`；路径删除不等于历史文本已审。`web-loaders/falcon-style-loader/README.md` 是样式工具说明，与设备渲染另验。

VM 的 40 项变化包含前述 6 篇根及 docs 文档、4 个 scripts 路径，以及以下 30 个 `vmgui/` 文件。均已做 Python AST 索引，没有执行测试。

| 文件（以下省略 `.py`） | 审阅用途及缺口 |
|---|---|
| `config`、`console/{harness,pages/command,term_view,terminal_panel}`、`term/errors` | 配置、状态委托、命令页、文本绘制、独立终端面板及失败类型。桌面会话能力非宿主 JSAPI。 |
| `console/{texts,theme,window,window_const,window_status,window_toolbar}` | 展示、主题、主窗、常量、状态和工具栏；状态标签不能替代属主校验。 |
| `tests/{test_merge_helper,test_own_vm,test_own_vm_ui,test_port_guard,test_procutil,test_terminal_panel}` | 六个新增套件分别涉及合并助手、实例归属、UI 委托、监听端点解析、快照与慢/失败会话。模拟对象不是实机并行验证。 |
| `tests/{copy_lint,render_console_shots,render_term_shots,test_copy_spec,test_shortcuts_focus,test_term_paint,test_texts_lint,test_theme_contrast,test_toolbar_overflow,test_units,test_window_structure,window_base}` | 文案、渲染快照、快捷键、对比度、溢出、结构与夹具；不作为笔端可见画面或物理触控证明。 |

### 完整树分母、索引与缺口

`git ls-tree -r` 按仓名和路径计叶节点，不计目录；旧版来自本地 12 份递归树。按路径和 blob ID 比较，非重命名检测或权限位审计。12 个固定头共 **4,975** 个唯一在树路径。第二轮对 **738** 个选定路径重算 Git blob ID 并索引文本（647 个不同 blob，含定制源码、脚本、文档、测试、许可与配置）；原始对象与检出行尾不同时取原始对象，最终选集中缺失 0。索引提取行数、标题/符号、异步、资源释放、目标、存储和失败路径位置；人工结论限于上列路径及相互调用关系，不能把自动分析次数报成人工逐行深读次数。

| 仓库 | 在树路径 | 文本索引 | 其余路径分类 |
|---|---:|---:|---|
| Cloudpan | 9 | 9 | 无 |
| miniapp | 238 | 122 | 上游 79、资源 32、元数据 5 |
| aiot-vue-cli | 141 | 113 | 资源/编译产物 23、元数据 5；旧树 108 路径同内容、23 改、10 增、24 删 |
| dictpen-vm | 2197 | 305 | 通用库 1717、资源/产物 161、原始夹具 13、元数据 1；2157 同、29 改、11 增 |
| miniapp-template | 286 | 119 | 内嵌工具余项 85、上游 79、元数据 2、资源 1 |
| miniapp-app-template | 15 | 10 | 元数据 4、资源 1 |
| miniapp-package-template | 10 | 8 | 元数据 2 |
| apftool-rs | 18 | 16 | 元数据 2 |
| AliOS-Things | 2014 | 3 | 通用上游 2011；另核内核入口样例 |
| youdao-pen-loli | 8 | 8 | 无 |
| YDpen-3rd-applist | 18 | 18 | 无 |
| penosext.github.io | 21 | 7 | 资源 13、元数据 1 |

未进入正文索引的 4,237 项包括通用上游 2,011、依赖 1,875、资源/产物 231、模板内嵌工具余项 85、元数据 22、原始夹具 13。目录归类是审阅策略，不证明第三方代码从未改动。模板内嵌 CLI 的 `src/` 下 JS、说明、许可与根包声明已纳入；其余目录不应与独立 CLI 等同。通用运行库和 SDK 头文件未逐行溯源，发布附件、未纳入的生成文件及旧版删除文件没有全文覆盖。

## Handoff

交给构建维护者：先核 CLI 来源和许可，分开验 `main`、`bin`、图标、证书与 AMR。交给运行时维护者：优先做等待中卸载、会话迟到事件、清单与实际导出不符三类离线回归。逐文件临时表 `pen-review/review-index.txt`（D 盘研究目录，不入库）按仓名、路径、blob、分类、与旧版差异、行数、同源引用、符号和关注行登记，另有 24 条删除记录。上游检出任务曾超时，最终以逐项内容校验为准；缓存不是发布来源。以上均为建议，非已新增功能。本审阅未安装依赖、编译、运行上游、接触设备、下载发布附件、修改网络或图形实现、提交或推送。
