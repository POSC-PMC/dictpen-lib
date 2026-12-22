# POSC-PMC 公开仓库复核与交接（2026-12-22，Asia/Shanghai）

**结论：仓库仍为 6 个，4 个默认分支已更新。** 旧版资料可追溯，但应更新运行时源码位置、SDK 多分块校验和机型预设。最值得纳入本地回归的是 **10 份预设基础字段一致，7 份资源预算不同**；另有两代 X6 Pro 共用设备标识与逻辑尺寸，按型号或尺寸自动选 ABI 会混淆。

## 计划与审查单

- [x] 以 [12 月 20 日基线](sources-posc-community.md#六仓库完整清单与筛选理由) 与 `build/community-fusion/posc/` 已有缓存为起点，查公开组织页、默认分支和增量。目标是静态来源复核，不指定实机 profile。
- [x] 六仓各核对文档与相关源码或原始笔记；按固定修订区分声明、实现、模拟预设及作者实测。只提炼事实，不移植第三方源码。
- [x] 对照 stock profile 与 SDK，记录能复查的路径、字段、冲突和本地落点。以覆盖表、差异表、未验清单齐备为交付门槛；仅新增本文，回滚无需改实现。

## 清单、版本和遗漏

[GitHub 组织仓库页](https://github.com/orgs/POSC-PMC/repositories) HTTP 200，嵌入数据 `repositoryCount=6`、`pageCount=1`，六个唯一仓名与旧表相同，含一个 fork。匿名 REST 仓库及成员端点返回限额错误，**不是空集合**；只沿用旧文“当时公开成员为零”，本次未证明成员状态。六仓经 `git ls-remote --symref` 读取精确 `HEAD`；以默认分支为准，不用时间戳、标签或同名远端跟踪引用替代。以下链接固定本次完整 SHA。增量为旧版到新版可达新增提交数 / `git diff --no-renames --name-only` 路径数，含文档、配置及子模块指针。

| 仓库（默认 main，例外注明） | 12/20 → 12/22 | 增量 | blob 数 | 本次复核点 |
|---|---|---:|---:|---|
| [DictionaryPen-Notes](https://github.com/POSC-PMC/DictionaryPen-Notes/tree/1e4dbeb705cd9ffc4c532c2302447e01426b2332) | 1e4dbeb → 相同 | 0 / 0 | 47 | README、固件 JS、应用键盘及机型笔记；文档仓，未作可执行实现认定 |
| [dictpen-lib](https://github.com/POSC-PMC/dictpen-lib/tree/30c4836e1afd9cea7aa6f7b1488d0a4a6a95f520) | 30c4836 → 相同 | 0 / 0 | 144 | README、package、OpenFalcon adapter、测量视口、键盘；复用同修订缓存 |
| [OpenFalcon](https://github.com/POSC-PMC/OpenFalcon/tree/93859065a18f694a47cb6c19277b58037af7c8e1) | 71ad42f → 9385906 | 21 / 179 | 326 | README、JSAPI 拆分、会话策略、10 个 stock profile；提交标为 0.4.3-beta.32 |
| [OpenFalcon-SDK](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/81c03be288479e7af3b9f4fa3b7deb4f5656c11b) | b6b0ad5 → 81c03be | 7 / 18 | 154 | README、预设、CLI 验包、Vite 插件、shell/device；根与 sdk 子包均报 0.1.0，须另记 SHA |
| [OpenPenOS](https://github.com/POSC-PMC/OpenPenOS/tree/137c6b122f6844f32a44be3303d31037e2cf186e) | fef1755 → 137c6b1 | 15 / 13 | 120 | README、板级配置与契约检查；另有 1 个 `openfalcon` gitlink 指向上表 9385906，非额外 blob |
| [piliplus-openfalcon](https://github.com/POSC-PMC/piliplus-openfalcon/tree/0c80c81a90af6e506443b761a2c610b4f60524c6)（fork，`openfalcon`） | 304521b → 0c80c81 | 1 / 3 | 2,143 | PEN_PORT 与三个变更 Dart 文件；移植说明引用的 `pen` 分支不是本次 HEAD |

合计 **2,934 个 blob 路径**，较旧表净增 131；未变化仓按同 SHA 的旧 tree 计，变化仓按新 Git 树计。覆盖指仓库与文件目录清单、选定文本及关键契约，不等于逐行审完所有文件。未递归子模块、枚举所有非默认分支、审核二进制、发布件、私有或成员仓。未发现旧表漏列公开组织仓库。旧表的许可边界继续保留：Notes/OpenPenOS 未确认统一授权；dictpen-lib 远端包 `0.0.0` 标 ISC，与根 LGPLv3 文本不一致；OpenFalcon 与 SDK 根 MIT 不涵盖全部依赖；PiliPlus 基线 GPLv3、子组件独立声明。未作完整许可审计。

## 机型预设：静态检查通过仍有预算偏差

按 [OpenPenOS 契约检查 L170–209](https://github.com/POSC-PMC/OpenPenOS/blob/137c6b122f6844f32a44be3303d31037e2cf186e/scripts/check-contracts.sh#L170-L209) 独立对读 [CLI DEVICE_PRESETS](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/cli/src/presets.ts#L19-L159) 和 [stock JSON](https://github.com/POSC-PMC/OpenFalcon/tree/93859065a18f694a47cb6c19277b58037af7c8e1/profiles)，不是运行上游整套 CI。id、boardId、platformId、宽、高、左手模式及 tier（堆上限 ≤24 为 lite）10/10 匹配。**tier 相同不代表数值相同**。三元组为 `jsHeapLimitMB / maxIdleBackgroundApps / 图片缓存 MiB`；图片缓存取 `imageCacheMaxMB` 或 `imageCacheMaxBytes ÷ 1,048,576`，后者有六份，不当缺失或零值。

| SDK id | 逻辑宽×高 | SDK | stock | 判定 |
|---|---:|---:|---:|---|
| r3 | 640×172 | 24/0/4 | 24/0/4 | 一致 |
| x3、x3s | 800×254 | 96/2/32 | 48/2/8 | 预算不同 |
| x7 | 960×266 | 96/4/32 | 48/3/24 | 预算不同 |
| x7pro | 936×280 | 96/12/40 | 48/3/24 | 预算不同 |
| p6、x6pro | 960×266 | 96/4/32 | 48/3/16 | 预算不同 |
| p5 | 960×266 | 96/4/32 | 48/2/8 | 预算不同 |
| x5 | 800×254 | 24/0/4 | 24/0/4 | 一致 |
| x6pro_cv1826 | 960×266 | 24/0/4 | 24/0/4 | 一致 |

- [X7 Pro stock L59–65](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/profiles/youdao-x7pro-stock.json#L59-L65) 明写 25,165,824 bytes。SDK 的 40 和后台数 12 不应当作真机承诺。原厂固件、OpenFalcon stock 配置、模拟器预设与实际可用余量是四种证据。
- `x6pro` 指 `youdao-x6pro-rk3562-stock.json`，`x6pro_cv1826` 才指 `youdao-x6pro-stock.json`。两者同 `youdao-x6pro / melon_platform / 960×266`。建议冲突时要求显式 profile，校验目标进程 ELF、libc/loader、符号版本；未知返回未知。预设表新增 x3、x7、p6，不代表新增三台已验设备。

## 源码与笔记交叉核对

1. **宿主与键盘。** [新版系统注册与 IME](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/src/jsapi/system_jsapis.cpp#L440) 的全局 start/close 在 L440、619，注册在 L1504–1505；另一条 Promise `openIme` 在 L3432，SDK `packages/sdk/src/device.ts:259` 包装。两条路径不可共用取消成功判据。[存储注册](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/src/jsapi/jsapi_fs_storage.cpp#L1010) 已移出旧大文件。与 [dictpen-lib adapter](https://github.com/POSC-PMC/dictpen-lib/blob/30c4836e1afd9cea7aa6f7b1488d0a4a6a95f520/features/openfalcon/universal/openfalcon.ts#L98-L130) 和 README:88 对照，保留显式注入、未知值 null、读回不证明落盘的边界。
2. **保活不是持久化。** [SDK shell](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/sdk/src/shell.ts#L230-L317) 已有 pin 查询、设置及清理过滤；[原生 setter](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/src/jsapi/jsapi_pm_am.cpp#L300-L339) 检查 shell 权限，[会话回收](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/src/runtime/session_manager.cpp#L3228-L3282) 在严重低内存仍可回收 pinned 会话。普通应用优先做可恢复快照、重复销毁及迟到回调隔离，不默认请求保活。
3. **构建。** [Vite 插件](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/vite-plugin/src/index.ts#L397-L433) 已处理多个业务模块，根 `app.js.bin/index.js.bin` 仍是 BC1 提示入口；[CLI 校验](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/cli/src/verify-amr.ts#L224-L241) 对 BC5 模式下 `of_app/` 各 `.js.bin` 查非空和首字节，对残留 JS 报警。建议离线用例覆盖嵌套分块、空块、错 tag、源码模式；首字节合格不证明模块依赖闭合、反序列化或执行。
4. **应用移植。** [PEN_PORT](https://github.com/POSC-PMC/piliplus-openfalcon/blob/0c80c81a90af6e506443b761a2c610b4f60524c6/PEN_PORT.md#L3-L7) 记载基线 2.2.1 和集成配方。当前 `lib/utils/storage_pref.dart:274–283`、`lib/plugin/pl_player/controller.dart:892,957` 读取平台偏好，[兼容层 L1–43](https://github.com/POSC-PMC/piliplus-openfalcon/blob/0c80c81a90af6e506443b761a2c610b4f60524c6/lib/utils/pen_player_compat.dart#L1-L43) 接受注入偏好且限制尺寸。可借鉴“显式候选、保留回退、无效尺寸不进入计算”，不推导为 Falcon 已具备同一播放路径。

### Notes 补查：限定证据范围

以 [1e4dbeb 目录](https://github.com/POSC-PMC/DictionaryPen-Notes/tree/1e4dbeb705cd9ffc4c532c2302447e01426b2332) 为准，不以技能索引旧 `e58236f` 代替。以下为上游作者样本，均非本轮实测。

| 原文相对位置 | 融合约束 |
|---|---|
| `chezixiang/rk3562-app/firmware-js/runtime.md:3–9`；`chezixiang/cloudbrowser/full-scope/device-app-and-keyboard.md:23` | 容器全局、桥接调用、ES 模块分层；服务与页面上下文分开。键盘引擎准备与编辑会话分离，销毁、替换后旧结果失效 |
| `chezixiang/x3s/probe-results.md:17,39,45` | AArch64/glibc 2.29 宿主不因存在 32 位库而改变；480×800 面板、800×254 逻辑视口与触控映射分别验证 |
| `chezixiang/s7p/field-observations.md:78,107,146` | 模块读取未求值，全透明帧未证明物理黑屏；不同任务不拼接固件和渲染结论 |
| `HuaYuCastle/YDX7P/应用开发踩坑总汇.md:41,183,218` | `vh/vw/rgba` 限制是该固件和构建链的作者记录，截图未附；静态 opacity 待验。README:63 的摘要不能扩展为全型号禁令 |
| `ptrfufu/a6p/A6P机型差异与维护指南.md:12,297–299` | A6P 与 X8P 样例同 560×170，前者 ARMv7/uClibc、后者 ARMv7/glibc 2.33；十预设之外仍有设备，不用近似预设补齐 |

## 大型镜像：PiliPlus 增量逐文件核对

[基线 217fb54 → 当前 0c80c81](https://github.com/POSC-PMC/piliplus-openfalcon/compare/217fb54f51f6764176319bbdedab2a7522d75401...0c80c81a90af6e506443b761a2c610b4f60524c6) 与上表「上次调查 → 当前」是不同区间。基于 `git diff --name-status` 计 **471 路径 = 外层 28 + ports 443**；其余 1,672 条为当前树中相对基线未变的业务/平台路径。`ports/` 是整体新增的内嵌第三方树，不能推断 443 个全是词典笔改写。以下文件均相对该 fork，Dart 路径除测试和 hook 外省略 `lib/`；核对定位和行为，不代表跑过 Flutter 测试。

| 外层文件（数量） | 定制证据 → 复用判据 |
|---|---|
| `README.md:1`、`PEN_PORT.md:3–7`、`.github/pull_request_template.md:3–11`（3） | 移植入口、上游版本和集成配方、脱敏及验证必填项。贡献说明链向外部集成仓，版本以实际 checkout 和 manifest 分列 |
| `manifest.json:4,11`、`pubspec.yaml:10,25,42–45`、`pubspec.lock:1321–1331`、`tools/build-openfalcon-amr.sh:117,147–148`（4） | 2.2.1 / flutter-v1 对应 Dart 2.2.1+1；锁文件仍有相邻目录 SDK 路径，不是自足包。脚本还调整字体并传两项编译常量，单设移植文档中的一项不足以选择 OpenFalcon |
| `linux/CMakeLists.txt:21–30,87`、`linux/runner/my_application.cc:24–34,142,157`（2） | 目标 sysroot 和安装目录、运行时环境变量控制 GTK Back→Escape、触摸取消等；Dart 编译常量不等于 GTK 进程环境变量 |
| `main.dart:100–104,161–173`、`utils/device_utils.dart:31,46–48`、`pages/main/view.dart:50–67,111–130`（3） | 兼容层安装、finish 和设备分流；`OPENFALCON_PEN` 蕴含 `isPen`，逆向不成立。桌面监听和退出行为须按宿主成对验证 |
| `utils/desktop/tray_controller.dart:25,86`、`utils/desktop/window_controller.dart:39,178`、`utils/connectivity_utils.dart:10`（3） | 两类桌面控制器在 OpenFalcon 提前返回；连接判断直接 true 是应用假设，不作为真实在线状态 |
| `pages/setting/models/style_settings.dart:56,71`、`pages/setting/models/video_settings.dart:462`、`common/widgets/image_viewer/gallery_viewer.dart:519`（3） | 笔端裁剪桌面选项、播放设置分流、相册复用宿主视频展示。设置可见性和媒体实际可用性分别验 |
| `plugin/pl_player/controller.dart:854–911,1362–1404`、同目录 `utils/fullscreen.dart:12`、`view/view.dart:1213,2045–2060`（3） | 宿主播放参数、音量版本控制、避用桌面全屏及按控件可见性切换交互。与相册路径同验宿主组件退出和重入 |
| `plugin/pl_player/view/widgets.dart:415`、`plugin/pl_player/widgets/player_time_display.dart:7`、`test/utils/player_time_display_test.dart:6`（3） | 时间控件独立，测试意图为窄屏及时间更新后布局保持有限；不证明物理触控命中 |
| `utils/pen_player_compat.dart:4–43`、`utils/storage_pref.dart:236–288,860–898`、`utils/pen_system_volume.dart:42–64`、`test/utils/pen_player_compat_test.dart:5–34`（4） | 配置归一、保留主动软解选择、读写系统音量及尺寸预算；测试覆盖宽高两方向和方法排序，非实机编解码能力声明 |

### `ports/cnativeapi`：固定发布包逐文件比对

**前轮剩余 431 项全部与发布包逐字节一致。** 加上首轮 12 项，fork 的 443 个文件中 442 个与上游完全相同，唯一有内容修改的是 [hook/build.dart](https://github.com/POSC-PMC/piliplus-openfalcon/blob/0c80c81a90af6e506443b761a2c610b4f60524c6/ports/cnativeapi/hook/build.dart#L16-L24)。另有上游测试树未随 fork 收录，不能概括成整包只改一行。

- [pubspec.yaml:1–6](https://github.com/POSC-PMC/piliplus-openfalcon/blob/0c80c81a90af6e506443b761a2c610b4f60524c6/ports/cnativeapi/pubspec.yaml#L1-L6) 指向 `libnativeapi/nativeapi` 的 Dart 绑定。以 [pub.dev 0.5.10 版本元数据](https://pub.dev/api/packages/cnativeapi/versions/0.5.10) 和[同版发布包](https://pub.dev/api/archives/cnativeapi-0.5.10.tar.gz) 为独立基准，下载实算 SHA-256 `c43703998995e132b0656d2b8a95ed2bedc6b22ccee2c827bcdc075e0330e319` 与元数据相符。核对对象为 fork `0c80c81` 的 `ports/cnativeapi` 子树 `229c32bf79522490541262f6c04cc559b3e556ad`，非上游浮动 main。
- 对归档 744 个普通文件按相对路径与 Git 树双向求差，按原始字节算 Git blob ID，不归一换行；无归档软硬链接、无重复路径，共有条目可执行位差异 0。`cxx_impl/` 保留 428 个全同；其他 15 个中 14 同、1 改；fork 独有 0。仅上游有的 301 个全部位于 `cxx_impl/tests/`，含 `ohos_smoke/README.md`。该遗漏说明测试材料不完整，并非 301 项运行时改写。
- 保留的 8 份 MD（包根 CHANGELOG、README；`cxx_impl/` 的 AGENTS、CLAUDE、README、`docs/linux-window-controls.md`、`docs/winui3.md`、`src/platform/ohos/README.md`）、两份 LICENSE 与包描述均未改。移植说明在外层 PEN_PORT；没有发现 `ports` 内定制文档。
- **仅有的源码差异**：对照发布包，[基础移植 b74eeda](https://github.com/POSC-PMC/piliplus-openfalcon/blob/b74eeda873971a67e5a76055f3274b436e71f23c/ports/cnativeapi/hook/build.dart) 已读取 `userDefines.sysroot`，Linux 指定 sysroot 时仅接受 ARM64，补充 aarch64 目标、sysroot、GCC 工具目录、lld 参数并给 pkg-config 的 cflags/libs 两条查询传入目标搜索路径。当前 L22、79–96、181–185 可复核；不是 ARMv7 通用方案。随后 [304521b](https://github.com/POSC-PMC/piliplus-openfalcon/commit/304521bc365c4966c3e13cc3fb2de5f9697e6e27) 相对 b74eeda 在整个 `ports` 只改 hook 的提前返回条件，新增 `OPENFALCON_SKIP_CNATIVEAPI == '1'`。到 0c80c81 再无 `ports` 差异。当前 hook blob `2b769bf5cc0de8aff93894869956edabc736858f`。
- **构建边界**：[AMR 脚本 L144–148](https://github.com/POSC-PMC/piliplus-openfalcon/blob/0c80c81a90af6e506443b761a2c610b4f60524c6/tools/build-openfalcon-amr.sh#L144-L148) 给下游构建命令显式传此变量；若环境透传至 hook，会在寻找 core 和创建 `CBuilder` 前直接返回。因此不能由 sysroot 配置或依赖源码存在推断本条打包链已编译或装入该库。未验证下游环境传播、最终包、动态加载或设备行为；发布包匹配不等于独立 `nativeapi-core` Git 提交溯源或作者归属证明。

## 补查：目录、正文覆盖及版本冲突

六仓均以 Git 树全量列路径，独立按 `blob <长度>\0<内容>` 核对提取文本与对应 Git SHA-1（允许 CRLF 还原 LF 后再比）。**825/825 匹配**。逐文件静态筛查读取全文，检查机型、生命周期、字节码和能力关键字及文档契约；下表的正文数不等于逐行人工深读数。`dictpen-lib` 另有 `third_party/iot_miniapp_sdk` gitlink，同 OpenPenOS 的 gitlink 一样不计入 blob。

| 仓库 | 校验正文 / blob | 其中 MD、HTML、CSV | 未读正文范围 |
|---|---:|---:|---|
| Notes | 47/47 | 47 | 无；技术笔记 45、表格 2，表格仅作库名线索 |
| dictpen-lib | 144/144 | 4 | 无；不追入外部 SDK |
| OpenFalcon | 323/326 | 12 | 图标 PNG、两个拼音词库 DAT/BIN |
| SDK | 149/154 | 25 | PNG、WASM、两个 MP3、一个 MP4 |
| OpenPenOS | 118/120 | 14 | 手册 PDF、插图 PNG；已查同目录 HTML，未证实两种手册版本相同 |
| PiliPlus | 44/2,143 | 15 | 首轮提取外层 32 项和 ports 12 项；追加通过同版发布包原始字节校验其余 431 项。仅目录的 1,668 条均属外层未变文件 |

两轮合并按路径去重：**825 项直接提取 + 431 项发布包同字节比对 = 1,256 项内容核验**，其中 PiliPlus 475 项。余 1,678 项为 1,668 项外层通用未变文件和其余仓 10 项非文本材料。归档额外 301 个文件不在 fork 内，不计入 2,934。

### 文档与实现的交叉判据

- **SDK 指南与预设冲突**：[multi-device.md:9–15](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/docs/guide/multi-device.md#L9-L15) 表仅列七项，漏 `x3/x7/p6`，把 `x6pro_cv1826` 标作 pro；CLI L145–157 为 **lite**，与 stock 堆 24 的分级规则相符。P5 指南后台 3–4、CLI 4、stock 2；X7 Pro 指南 12 与 CLI 吻合，不与 stock 吻合。`docs/index.md:21` 为模拟器概览，`packages/cli/assets/sim-studio.html:224` 从预设读宽高，不是测量端口。
- **SDK 构建与交互**：`docs/guide/{getting-started,first-app,architecture}.md` 分别侧重环境、模拟器、包结构。`packages/vite-plugin/src/index.ts:247–262` 先读 manifest 的 `openfalcon.codeSplitting`，显式插件选项优先；不能把新增分块能力当成所有产物默认形态。`docs/guide/strip-layout-css.md:3` 限定非 WebView；`packages/vite-plugin/src/sfc.ts:286–292` 针对单类 `.class:active` 特判，不能外推复合选择器。`docs/ui/{components,theming-icons}.md` 仅约束相应组件库。
- **SDK API**：`docs/api/device-system.md:14–21` 的“无需 UUID”只针对 `openIme`；`media-audio-video.md:16,65` 音频会话仍有 UUID，`intents-and-storage.md:93–113` 有退订和多入口。`guide/storage-and-state.md:26` 的后台分级与快照需求不能覆盖特定实例预算。`api/{web-globals,data-sqlite-zip,net-and-ai,dev-inspector}.md` 为上游宿主接口说明，未验其在原厂的存在性。`advanced/{custom-launcher-sysui,flutter-and-native,game-development}.md` 涉及系统角色或独立 ABI；`troubleshooting/{ai-skill,common-pitfalls}.md` 和上游 SKILL、AGENTS 只作开发说明，非能力证明。
- **运行时**：`docs/ARCHITECTURE_REVIEW_AND_ROADMAP.md:10` 引用 12 份 profile 是总体口径，本轮取名为 `*-stock.json` 的 10 份；`CODE_MAP.md` 与 `POST_REFACTOR_REVIEW_AND_RENDER_ROADMAP.md` 属定位和规划，重构后优先看当前注册位置。`openfalcon-sdk-architecture.md`、`openfalcon-flutter-sidecar-architecture.md`、`STOCK_SIDECAR_RE_AND_ADAPTATION.md` 分层使用；`device-sleep-prevention.md` 讨论常亮，非后台 pin。`stock-falcon-symbols.md`、RK3562 与 ROCKCHIP 专题只作为宿主样本。
- **OpenPenOS**：`boards/youdao-p5/HARDWARE.md:84` 为 480×960 面板，不能替代 SDK 的 960×266。`docs/re-archive/x7p-long-battery-hardware-and-touch-re.md:3` 的平台为 `y02_1_platform`，不是 CLI X7 Pro 的 `popcorn_platform`，禁止按相近营销名合并证据。X3S 板级记录、音频、显示供电、窗口合成、Mali、X7P 性能、PMS 归档分别限定在其原机/系统；`services/openpen-aid/README.md` 属服务进程，非应用内内置契约。
- **dictpen-lib**：`README.md:84,103,110`、`docs/architecture.md:3,26`、`docs/features.md:5` 对照：JS 目标、native 目标、布局端口分别选取；`examples/openfalcon-device-test/README.md:3` 明记原厂宿主中的内存 fixture，**不是 OpenFalcon native 验收**。Notes 的 CloudBroswer 会话、输入、文件和交接系列用于查身份失效与证据分层；wanfeng74 源笔记 A–E 与汇总属于同一来源，避免重复计票。其余平台运维资料只筛查归属，不移植。

**深读缺口**：内容核验不等于人工逻辑审计。PiliPlus 外层 28 项按文件列出核对点，`ports` 全部路径已与固定发布包比较且已复核唯一修改文件；其他仓按本报告引用的契约位置做定向语义复核，未逐行审完所有定制源码、测试、构建链和文档。设备固件与旧归档的对应关系仍待复查。

## Handoff

- **建议顺序**：先补 profile 冲突、预算单位和未知值测试，再补多分块验包及生命周期用例。已有 [Falcon sleep](../features/core/universal/falcon-app.ts#L122-L131) 用 `scope.own` 在卸载时拒绝 `ECLOSED`；旧建议通用 `scope.wait` 应先评估复用，勿把应用层描述成完全缺失。已有 [键盘会话](../features/media/universal/media.ts#L191-L225) 和 [SSE 文本解析](../features/http/universal/sse.ts#L28) 不重复计作新融合。
- **本轮验收**：组织 HTML 计数与六个 Git HEAD 对照，四仓增量和子模块指针检查，10 组预设七项规则与三项预算独立静态对照。未跑上游脚本、构建、真机、性能或发布测试；未修改网络、GPU 或设备实现。在线状态随分支推进会变化，复查按表中 SHA 取证。
- **范围与回滚**：`tree-cf8898f6570fe887 / posc` 仅新增本文，未提交；移除本文即可撤销此项。临时 Git 元数据及文本样本位于 D 盘 `home/tmp/posc-review-2213/`，不作为依赖；原缓存未改。成员分页、完整逐文件审计、许可细分及实机验证均保留未验。
