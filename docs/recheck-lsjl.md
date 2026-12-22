# ls-jl 公开仓库复核与多目标融合交接

2026-12-22（Asia/Shanghai） · `tree-cf8898f6570fe887 / ls` · 对照 [12 月 20 日清单与逐仓许可记录](sources-lsjl-community.md#完整仓库清单)。

**结论：29 仓无增删，29 个默认分支名及提交均未变化。** 本次从 6 份完整树扩展到 29 份完整路径索引，补足此前只看根 README 或 HTML 的缺口。仍按 11 项应用、文档和工具，4 项平台边界，14 项不纳入分类。最值得吸收的是目标与产物身份校验、设备画像匹配、隐藏与卸载分离，不是把其他宿主当成 Falcon 的兼容层。

## 计划与审查单

- [x] 核实个人账号、含 fork 的仓库集合、默认分支、固定提交及分页；基线为工作区 `build/community-fusion/lsjl/`，新增缓存隔离在 D 盘。
- [x] 对各仓目录树核验截断；对有实现的仓选取入口、构建、配置或关键函数，与文档互证；仅有资料的仓明确缺源码。以路径覆盖与样本核对验收，不以目录数冒充源码阅读数。
- [x] 输出可独立实现的检查及反例。目标画像仅作来源案例，不设默认机型，不接设备、不运行上游代码、不改 SDK 实现。交付仅本页，回滚仅撤回本页新增。

## 覆盖与可复核方法

[主体](https://api.github.com/users/ls-jl) 为 User、`public_repos=29`；[owner 分页](https://api.github.com/users/ls-jl/repos?per_page=100&type=owner) 返回 29 项，无下一页链接，名称集合与缓存相等。逐仓 `git ls-remote --symref <URL> HEAD` 对照基线完整 SHA 和分支名；下表短 SHA 指向基线同名行的完整提交链接。除 AliOS-Things、Pen-LVGL 为 `master`，CasioEmuLite 为 `stable`，内核为 `dictpen/rk3562-5.10.160` 外均为 `main`。未对标签、release 资产、非默认分支或成员账号作无变更声明。

6 份同 SHA 缓存树 + 23 次 GitHub 递归树查询，其中 4 次 `truncated=true`。后续 REST 根树请求遇到配额 403；四仓均另以 `git clone --bare --depth=1 --filter=blob:none --no-tags` 取 Git 元数据，核对 HEAD 后用 `git ls-tree -r -t HEAD` 统计，替换截断结果，不相加。树项含目录、文件及 gitlink，不含根节点；不展开外部子模块、LFS 内容。全表 **1,732,742 项**。

| 截断仓 | REST → 完整 Git 树 | 补查重点 |
|---|---:|---|
| chromium | 57,308 → 573,626 | `chrome/VERSION` 与 Pb 依赖锁对读 |
| rk3562-dictpen-kernel | 71,864 → 86,658 | `dictpen/README.md`、定制板 DTS、配置路径 |
| WPE4YDPv2-webkit | 60,960 → 66,757 | `Source/cmake/OptionsWPE.cmake` 与定制版说明 |
| y02-definitely-stock | 59,402 → 957,944 | `patches/android13/y02/README.md`、模块变更表与根构建入口 |

新增 34 份文本样本取自固定提交 raw，按 Git blob 对象校验；旧缓存抽查发现 `WPE4YDPv2/src/utils/keyboard-bridge.js` 为 22,173 字节，与同提交正确 blob 22,171 字节不一致，单纯统一换行也不相等。两份 L208 的状态集合相同，引用以[重取版本](https://github.com/ls-jl/WPE4YDPv2/blob/051d8baac9b3c7aa850a06d1650a927c943ad978/src/utils/keyboard-bridge.js#L208)为准；未修写旧缓存，差异成因未定。

## 逐仓样本、遗漏修正与取舍

表内路径相对各自固定提交根；与基线 README 和许可结论合读。树项数用于复核枚举，不代表逐文件通读。

| 仓库 | HEAD 前 12 位 | 树项 | 本次样本与结论 |
|---|---|---:|---|
| 2048forYDP | 5705ad82d680 | 214 | `src/pages/index/index.vue:762–766,1418` 两个生命周期入口都保存；`src/base-page.js:152–161` 卸载释放。可测重复保存，不等于已有合并写。 |
| AliOS-Things | a99f20706f9c | 31653 | `components/amp/engine/quickjs_engine/addons/advanced/audio/module_audioplayer.c:744` 有 QuickJS C 模块注册，不能由相同引擎推导 Falcon 导出或字节码兼容；不纳入。 |
| BeamMP-P2P | f8ff95844e71 | 5010 | 根无说明不等于无项目文档：`BeamMP-Launcher/README.md` 与 `src/GameStart.cpp:142`（相对该子目录）指向 BeamNG.drive 桌面启动器；不纳入。 |
| bes2600-txfix | 4bd4dd112fdd | 64 | `README.md`、`Makefile` 为板级组件与构建材料，仅列平台边界。 |
| casio-classwiz-emulator-download-links | 39177f6658e8 | 1 | 只有 `README.md` 下载索引，无仓内实现；不纳入。 |
| CasioEmuLite | 52938b78451f | 84 | `emulator/src/Emulator.cpp:14` 及 CPU/MMU 子树为 Casio 模拟器，未见目标适配证据；不纳入。 |
| chromium | f087a6341fe3 | 573626 | `chrome/VERSION:1–4` 为 162.0.8227.0，非 Pb 所锁定版本；`build/cp.py` 是通用工具，不据同名账号纳入。 |
| clawbot-weixin-standalone | 6e58a2bcb505 | 79 | `index.ts:9–19` 注册 Weixin channel 与 runtime，非设备侧桥；不纳入。 |
| Cloudpan | 29afcd6353f0 | 11 | `repo` 与 `js/app.js:129` 为资源聚合入口，仅用于追溯原出处，不继承资产许可。 |
| haasui-docs | 79e0aadc72bd | 135 | `docs/app/life.md:14,117–122` 分开 App 与 Page 回调；`docs/jsapi/system/falcon/pages.md:52` 为 Page 示例。仅文档契约，非实测调度保证。 |
| LiveAi | 09e5047a69b4 | 114 | `main.py:66–77` 初始化多种模型，服务入口与 Falcon 宿主不同；不纳入。 |
| moonlight_embedded_for_dictpens | ecd503d3d5b0 | 404 | `src/pages/frame/frame.vue:384–390` 隐藏和卸载均停止，上层业务需容忍连续 stop。 |
| note-review | cc165527972a | 39 | 根说明仅标题，但 `src/main.ts:1,17` 明确继承 Obsidian Plugin，补足先前空白；不纳入。 |
| note-review-skill | b7ba31dbd1ab | 8 | `SKILL.md` 与 `references/review-rubric.md` 路径指向笔记评审规则，非设备代码；不纳入。 |
| note-skill | 4e4c86c7f619 | 9 | `SKILL.md`、`references/layouts.md` 为笔记排版资料，不作为 Falcon 样式能力证据。 |
| Pb | 0d19a0046137 | 3723 | `README.md:157` 与 `chromium/sources.json:2–5` 一致，锁定上游 chromium/chromium 150.0.7871.256、`d3091a19…`；借鉴来源锁，不搬引擎。 |
| Pen-LVGL | a8d9a668d63d | 1854 | `platform/include/lvgl_platform/device_profile.h:33–54` 与 `platform/src/profile/device_profile.cpp:227–280` 提供身份、四角和独立触控变换的实证，非 JS 库。 |
| PenChat | 2c67db0557d8 | 1194 | `scripts/native-target.sh:2–24` 与 `tests/test_build_targets.py:22–37` 明确两种构建目标和命名约束；不迁移第三方依赖与设备标识。 |
| rk3562-dictpen-kernel | f22a33c54721 | 86658 | `dictpen/README.md:1–9` 标出 5.10.160-dictpen 与初版未启动验证；`arch/arm64/boot/dts/rockchip/rk3562-dictpen-y02-extended.dts:15` 为 Y02 板，树中另有 Y07、orange；仅平台线索。 |
| ToyTransformer | 23c2785c9161 | 7 | `model.py:4,49` 为神经网络 Block 和 SimpleTransformer；不纳入。 |
| twoyi | dd052a07a812 | 127 | `app/rs/src/lib.rs:197–213` 注册 Android Surface、MotionEvent JNI；非 Falcon 输入接口。 |
| wangye-browse-qi | ea250f27b51c | 136 | 无根 README，`src/pages/index/index.vue:611–625` 隐藏清理瞬态操作、卸载才释放；与 Moonlight 形成反例。 |
| WebAI-toolcalling-daemon | 5b40ae30a86a | 1538 | `DAEMON_PROTOCOL.md` 路径及 `packages/opencode/src/daemon/runtime.ts:99` 指向 opencode daemon；不纳入。 |
| wgpro | 21f72799f749 | 1 | 只有 `README.md`，未附仓内实现；不纳入。 |
| WPE4YDPv2 | 051d8baac9b3 | 1096 | `src/utils/browser-lifecycle.js:108–141,245` 对启动代次和可见性设防；键盘桥仅借鉴完成态分类。 |
| WPE4YDPv2-webkit | ebf5be6b695c | 66757 | `ReadMe.md:1–5` 自述定制基线 2.53-v7 / db028f9，`Source/cmake/OptionsWPE.cmake:4` 工程版本 2.53.3；二者与仓 HEAD 分列，仅作平台线索。 |
| y02-definitely-stock | caa03f903a91 | 957944 | `patches/android13/y02/README.md:1–9` 为 X7 Pro Android 13 Go 移植基线，`SDK_CHANGES_BY_MODULE.md:16,108` 与 `build.sh:125` 为系统构建资料，非原厂 Falcon 画像。 |
| YDPx7_WiFi_P2P | aa2b73b33479 | 173 | `PENMESH.md` 与 `src/pages/index/index.vue:37–47` 有静态导入和订阅 token 释放；仅取订阅所有权测试，缺模块不能靠页面回退。 |
| YoudaoPenToolbox | e08bab52ca8a | 83 | `YoudaoPenToolbox/Models/DeviceInfo.cs:5–14` 把序列号与型号组合显示；只参考主机设备选择，公开记录应脱敏，不能用型号决定 ABI。 |

## 建议交给 SDK 的独立验收项

1. **构建身份与画像分开。** [PenChat 选择器](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/scripts/native-target.sh#L2-L24)和[上游测试](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/tests/test_build_targets.py#L22-L37)分别将 `rk3562` 对应 AArch64 / ELF machine 183 / `aarch64-linux-gnu`，`cv1826-s` 对应 ARM / 40 / `arm-linux-gnueabihf`。建议 SDK 以自己的 target 表核对 `-dumpmachine`、包内实际 ELF class/machine、loader、libc、符号版本和产物名；未知目标、串包、同为 ARM32 但 libc 不同均应失败。两个上游目标不证明第三种 uClibc 可用，也不应继承无参默认目标或序列号。
2. **身份匹配与坐标分别测试。** [Pen-LVGL 实现](https://github.com/ls-jl/Pen-LVGL/blob/a8d9a668d63d69176e0c7a28740143381699a4c6/platform/src/profile/device_profile.cpp#L227-L280) 对 model、firmware、pcba、machine、libc、bits 逐项相等，检查显示四角是否越界，触控单独逆变换。建议合成非方屏、各向旋转、正负偏移、边沿与越界样本；显示四角通过不代表触控已验证。零匹配或多匹配时报告冲突，不按分辨率猜画像。
3. **区分暂停和终止。** [Moonlight](https://github.com/ls-jl/moonlight_embedded_for_dictpens/blob/ecd503d3d5b09dc520dd9e33b9da2f34a045c34a/src/pages/frame/frame.vue#L384-L390) 与 [wangye](https://github.com/ls-jl/wangye-browse-qi/blob/ea250f27b51cb07fd919c43ca005c96765297abd/src/pages/index/index.vue#L611-L625) 的隐藏策略相反。分别模拟 `show→hide→show` 与 `hide→unload→迟到完成`，断言前者按页面策略恢复、后者不重启任务，订阅释放一次，等待明确结算。不能把某个页面隐藏直接等同永久销毁。
4. **版本来源分别锁定。** [Pb 依赖锁](https://github.com/ls-jl/Pb/blob/0d19a0046137bdce481395981b450c2b3ca9f6d5/chromium/sources.json#L2-L5) 与 [同账号 Chromium 版本](https://github.com/ls-jl/chromium/blob/f087a6341fe3e788f04baf0145dcbc21c94b606f/chrome/VERSION) 不同；[WPE 定制标签](https://github.com/ls-jl/WPE4YDPv2-webkit/blob/ebf5be6b695c41247cfe6ef850baae30df0222f6/ReadMe.md#L1-L5)与[工程版本](https://github.com/ls-jl/WPE4YDPv2-webkit/blob/ebf5be6b695c41247cfe6ef850baae30df0222f6/Source/cmake/OptionsWPE.cmake#L4)也不是同一字段。建议保存源 URL、不可变提交、组件版本与最终包哈希，避免把作者名、分支名或包装层版本当依赖身份。

## 逐文件补审：范围、反例与遗漏

基于上述固定提交再做两层静态检查。十二个项目遍历所有 blob；三个镜像按下述差异集取样。先排除常见二进制扩展名，对其余对象核对 Git blob、检测二进制、按路径分层，全文索引目标身份、机型、几何、生命周期、计时、输入、包、存储与待验提示。再对非第三方候选逐件建立启动/释放、计时/清除、订阅/退订、输入/关闭、目标/ABI、坐标/变换、包/校验、异步/失效八组行号关联，提取文档标题与引用并回读冲突。**6,148 份文本完成自动逐文件交叉检查；不是 6,148 份都经人工逐行深审。** 同文件配对既非充分也非必要条件，命中数不当作缺陷数。

| 项目 | 文档类 | 源码/配置等 | 测试类 | 交叉检查合计 | 第三方/生成层 | 资产或二进制 |
|---|---:|---:|---:|---:|---:|---:|
| 2048forYDP | 3 | 14 | 3 | 20 | 120 | 11 |
| bes2600-txfix | 3 | 61 | 0 | 64 | 0 | 0 |
| Cloudpan | 3 | 5 | 0 | 8 | 1 | 0 |
| haasui-docs | 110 | 1 | 0 | 111 | 0 | 0 |
| moonlight_embedded_for_dictpens | 17 | 103 | 1 | 121 | 172 | 43 |
| Pb | 650 | 1011 | 1485 | 3146 | 131 | 309 |
| Pen-LVGL | 69 | 169 | 31 | 269 | 1263 | 7 |
| PenChat | 177 | 399 | 460 | 1036 | 80 | 3 |
| rk3562-dictpen-kernel（差异集） | 3 | 150 | 0 | 153 | 0 | 0 |
| wangye-browse-qi | 5 | 19 | 2 | 26 | 78 | 6 |
| WPE4YDPv2 | 39 | 540 | 40 | 619 | 78 | 303 |
| WPE4YDPv2-webkit（映射集） | 3 | 39 | 0 | 42 | 0 | 0 |
| y02-definitely-stock（清单集） | 13 | 406 | 1 | 420 | 0 | 20 |
| YDPx7_WiFi_P2P | 7 | 31 | 4 | 42 | 78 | 17 |
| YoudaoPenToolbox | 2 | 69 | 0 | 71 | 0 | 3 |
| **合计** | **1104** | **3017** | **2027** | **6148** | **2001** | **722** |

分类按路径而非版权认定：文档含 `.txt`、许可、索引及聚合页（例如 haasui-docs 的 105 个正文页与 5 个顶层 Markdown）；测试按目录名识别，其他文本可能含脚本、资源和上游实现。第三方/生成层含 `third_party`、`vendor`、`node_modules`、`iot-miniapp-sdk`、`dist`、`.temp` 和压缩 JS；Y02 四个已列入补丁的 vendor 策略文件逐件归回源码层。资产或二进制含 693 个按后缀排除的对象与 29 个按 NUL 判断的对象。未审第三方层是否夹杂本地改动，未反汇编资产。

### 三个镜像的可比边界

- **内核**：[基线](https://github.com/ls-jl/rk3562-dictpen-kernel/commit/acdf68dc443a7c9a68be769abc6cf4d85617f283) 至 HEAD 以 `git diff --no-renames --name-only` 得 151 路径，合并根说明、词典笔命名路径后 153 条，全部有对象。该基线已含 test3 板级改动，不能说 151 是相对于纯净 Linux 的全部改动。
- **Y02**：[PATHS.tsv](https://github.com/ls-jl/y02-definitely-stock/blob/caa03f903a917d33a9ff03215d0a0968dd4d67c3/patches/android13/y02/PATHS.tsv) 的 final12 为 99 新增、298 修改、1 删除；supplement 为 2 新增、17 修改。417 条变更共 411 唯一路径，补丁 `diff --git` 路径多重集合完全一致。合并根说明、补丁集和定制路径共 441 条，缺少的 `rkbin/tools/config.ini` 正是表第 6 行删除项。其余 440 条含 420 份文本、20 个资产/二进制。补丁新增行去掉首尾空白后连 `+` 超过 10 字符才参与比对，在 HEAD 同路径找原文整行，不要求位置或顺序：380 个文件段全部命中，35 段无此类新增行，2 段部分命中（`x7_sitronix_ts_main.c` 与 `RKISP2ControlUnit.cpp`）。只证明文本重合，不证明补丁可应用。模块表明确排除的后续容器切换等未建立完整差异集。
- **WPE**：[初始导入](https://github.com/ls-jl/WPE4YDPv2-webkit/commit/9effc8745be9b7b0fab96b29cc69716c9a5c4ae0) 已带定制，下一次提交仅更新说明，库内没有可直接比较的原始 `db028f9` 父提交。以[外壳补丁目录](https://github.com/ls-jl/WPE4YDPv2/tree/051d8baac9b3c7aa850a06d1650a927c943ad978/wpe-drm/webkit-patches) 22 个 `.patch` 的 54 个文件段定位 39 个引擎路径，加顶层两份 Markdown 与 OptionsWPE 共 42 份。相同新增行比对得到 28 段部分命中、26 段无命中，**不能把外壳补丁集当作本引擎 HEAD 的精确差异**。未覆盖未被补丁指向的潜在定制，仍需另取匹配原版树重建差异。

### WPE 纯净基线补验（2026-12-22）

**尚未确定 `db028f9` 所属的纯净源树。** 这是来源身份缺口，不是把 2.53.3 工程号补齐就能消除的差异。

1. 本地 `git log` 核对：导入提交 `9effc8745be9b7b0fab96b29cc69716c9a5c4ae0` 没有父节点，树 `c00690d624fc33fe63be11404285ecabac0ddf0c`；HEAD 树 `4a1fcce8c6465c72f7022c9eb681011d0514f112`。两棵树逐路径比对只差 `ReadMe.md`，因此回退一次仍是带补丁的整树。抽查外壳来源声明仅链接 WPE 官网，未给该短 SHA 的完整仓库定位。
2. 以 `git ls-remote --heads --tags` 查 [WebKit/WebKit](https://github.com/WebKit/WebKit)、[WebPlatformForEmbedded/WPEWebKit](https://github.com/WebPlatformForEmbedded/WPEWebKit)、[ls-jl/WPE4YDPv2-webkit](https://github.com/ls-jl/WPE4YDPv2-webkit)，分别得到 9,456、534、1 条引用输出（含标签解引用行），无 `2.53-v7` 名称或 `db028f9` 前缀指针。仅查引用不能排除中间提交；再查三仓 GitHub commits 端点（[官方](https://api.github.com/repos/WebKit/WebKit/commits/db028f9)、[WPE 候选](https://api.github.com/repos/WebPlatformForEmbedded/WPEWebKit/commits/db028f9)、[下游](https://api.github.com/repos/ls-jl/WPE4YDPv2-webkit/commits/db028f9)），均返回 HTTP 422 `No commit found for SHA: db028f9`。[WebKit 短号解析器](https://commits.webkit.org/db028f9) 跳转到提交列表而非具体提交；[发行页](https://wpewebkit.org/releases/) 也未定位同名 `2.53-v7` 源包。以上只说明此次公开候选未解析出该基线，不能证明该提交从未存在。
3. **近似参照，非替代基线**：官方 `wpewebkit-2.53.3` 标签对象为 `9d72bc691d44064a471c9a05adaa6a15e0925fd8`，解引用至 [c708d5051afebc6b132661741dcae0a3658ba171](https://github.com/WebKit/WebKit/commit/c708d5051afebc6b132661741dcae0a3658ba171)，根树 `9cbadf86065b9a48dc3f7490307c26d67e9b009e`。以 `git ls-tree -r -z` 比较同路径的模式、类型与对象 ID，**不计目录**，不同于前文含目录树项。官方 453,759 叶项，下游 61,727 叶项。两边相同 56,891、同路径对象不同 4,461、仅模式差异 0、仅下游 375、仅官方 392,407（其中 `LayoutTests/` 297,872、`JSTests/` 68,378）。前述 42 个引擎候选中 17 个相同、25 个不同。混有上游时间差、打包裁剪及本地修改，**不得把 4,461 或 25 报作已确认定制文件数**。
4. 缓存 `*.all-refs`、`wpe-2533.git`、`wpe-2533.diff.json` 在下方 D 盘目录。若取得导入前仓库 URL 和完整提交/根树，或原始归档与可核验摘要、裁剪规则，再针对导入树重新比较，核清非补丁映射路径。当前未把相近标签纳入 29 仓统计或扩充 6,148 份文本的审阅口径。

### 人工回读与 SDK 验收补充

- **清单与旧文档分离**：各根 `package.json` 的 `version` 分别为 2048forYDP `0.1.4`、Pb `1.2.1`、PenChat `0.4.1`，Moonlight、wangye、WPE 外壳、YDPx7 均为 `1.0.0`，不是 release 核验。PenChat [共享平台说明](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/docs/SHARED-PLATFORMS.md#L3-L23) 自述历史 `0.2.34`，而 [当前配置](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/package.json#L4) 已更新。`native/lvgl-app/src/common.cpp:79–110` 仅 physicalPanel 且 90/270 度交换一次，另读触控旋转/偏移；`layout.hpp:7–15` 以逻辑高宽分三类。测正方形、宽恰等于三倍高、已旋转画布；分类阈值属该应用，不当硬件选择依据。
- **偏移与歧义**：[Pen-LVGL 合同测试](https://github.com/ls-jl/Pen-LVGL/blob/a8d9a668d63d69176e0c7a28740143381699a4c6/tests/host/platform_contract_test.cpp#L101-L130) 同一逻辑原点对应显示和触控的物理横坐标不同，固件仅变补丁版本即不匹配，重复画像返回歧义。只采纳区分两套变换的用例，不采纳固定坐标。
- **包内一致性**：[PenChat 更新测试](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/tests/test_update_platform.py#L14-L27) 同时检查主程序、辅助库、描述符及特定救援桥路径；该例外不是任意异构库放行条件。Pb `chromium/tests/test_encoder_inputs.py:88–106` 拒绝字符串伪版本、旧 SONAME 改名及残留旧载荷；`test_package_build_inputs.py:216–223` 不把能力开关当作 native 来源凭证。建议检查全部 ELF，而非只读顶层清单。
- **输入完成**：[HaaS input](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/docs/app/ui/input.md#L16-L20) 文档明确不依赖 click。PenChat `docs/Y07-OFFICIAL-IME.md:3–16` 与 `src/launcher/LauncherPage.vue:699–711,993,1124` 先建立代理、获取 UUID、监听完成并解绑，面板隐藏并非确认。wangye `src/utils/keyboard.js:25–40` 在排队前验 UUID，回调内未再验；WPE `src/utils/keyboard.js:35–50` 二次检查 UUID 与 disposed，但 `112–144` 仅排队关闭就派发业务。测试旧会话排队后立即切换、取消和页面卸载；要求离开 signal 栈、重新验代次、实际关闭后再派发。
- **八处同文件配对提示已回读**：2048 与 YDPx7 各 `src/pages/page/page.vue:38` 是 `$page` 托管 interval；2048 `src/pages/index/index.vue:1376–1378` 另有裸 timer 回退。Cloudpan `js/app.js:22,201,244` 是 DOM 订阅。WPE 与 Pb 各 `src/utils/display-resolver.js:338,351` / `362,375` 是短等待和超时竞速。wangye 键盘见上；Moonlight `src/pages/index/index.vue:536,844` 为延迟关闭和等待。重点测取消后迟到副作用，不将这些提示等同已复现泄漏。

## Handoff

- 唯一仓内新增为本页。只做静态取证与建议，未复制第三方代码；许可沿用基线逐项边界，未完成逐文件授权审计。无需恢复设备、构建目录或配置；本页为独立新增，可单独撤回。
- 审查缓存不随 SDK 分发，也不是运行依赖。
- 完整的是默认提交路径枚举，不是全文审计。未逐行审读大仓通用上游、每份定制补丁、第三方与生成代码，未验证下载资产、二进制、补丁可重放性或上游测试是否通过。未构建、未做设备启动、可见画面、物理触控或重复进退验收；上述用例均为待执行建议。
