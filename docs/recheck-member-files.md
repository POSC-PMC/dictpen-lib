# 成员仓逐文件补查 · 2026-12-22

**更正 [原成员报告](recheck-members.md) 的 Buildroot 缺口：** 第九仓有直接的词典笔配置证据，但不是第六个应用或管理工具。两个应用的固定源码树均存在未随树提供的相对导入，先核对构建输入，再把接口列入候选。公开账号与仓库数沿用原报告，本页不重算成员关系。

## 审查单和口径

- [x] 锁定原报告 5 个项目、3 个资料入口与 Buildroot 的提交，读取完整 Git 树，不执行外部仓库脚本。无目标设备 profile，回滚只涉及本页。
- [x] 逐路径读取 blob、复算带 Git 对象头的 SHA-1，与树中对象号比对。按文本、依赖、锁文件、资源及 Buildroot 父树分组；同内容保留各自路径。对项目文本逐文件提取结构、调用、导入、文档标题与引用，再人工追查下列跨文件关系、差异和反例。
- [x] 检查版本、页面注册、原生入口、工具链、依赖缺件和资料时效；不把自动扫描说成逐行人工审计。没有逐字校对词库、全量上游实现或逐例实跑文档。

### 可复核清单

树项含目录。文本列是**项目文本路径数**，含源码、配置、许可、说明、空占位；括号内是其中的 Markdown 数。依赖列为随附通用源码；资源列含图像、字典原始数据和编译库。各链接锁定完整修订。

| 固定树 | 树项 | blob | 文本（MD） | 依赖 | 锁 | 资源 | 通用父树 blob |
|---|---:|---:|---:|---:|---:|---:|---:|
| [langningchen/miniapp](https://github.com/langningchen/miniapp/tree/17d3a7e418358118fc74a01ede11561923a3c6e1) | 267 | 222 | 112（2） | 79 | 1 | 30 | 0 |
| [wyxdlz54188/LoliAPP](https://github.com/wyxdlz54188/LoliAPP/tree/f9a3dac4169e75308ee3443cb6731b9b4d1da292) | 680 | 584 | 310（138） | 78 | 0 | 196 | 0 |
| [langningchen/paper](https://github.com/langningchen/paper/tree/46a2251e5e894f3b589fabe62dc4dec7c67dc15b) | 63 | 54 | 31（1） | 17 | 0 | 6 | 0 |
| [wyxdlz54188/paper](https://github.com/wyxdlz54188/paper/tree/12b7e1d60dbe0a4b5a7644d5db6e22c3a36f7de7) | 67 | 57 | 34（1） | 17 | 0 | 6 | 0 |
| [wyxdlz54188/PaperP](https://github.com/wyxdlz54188/PaperP/tree/f0e72ebd6f0d9e6387de5ea670bb4d0d445c734c) | 26 | 20 | 20（1） | 0 | 0 | 0 | 0 |
| [POSCBBSFILE](https://github.com/wyxdlz54188/POSCBBSFILE/tree/6e25d91a6e44d392bc3ed2bd65ba780d10830c3e) | 1 | 1 | 1（0） | 0 | 0 | 0 | 0 |
| [POSC_qexo](https://github.com/wyxdlz54188/POSC_qexo/tree/a6c4933a0655fac59d95dba85edf9550f4dc6ff1) | 9 | 5 | 1（0） | 0 | 0 | 4 | 0 |
| [个人站](https://github.com/wyxdlz54188/wyxdlz54188.github.io/tree/2d9d6ad05640e177eda181fc9132f3aac5e7b154) | 43 | 34 | 33（24） | 0 | 1 | 0 | 0 |
| [Buildroot](https://github.com/wyxdlz54188/buildroot/tree/0e864641690acd78d5e770c650b5c1a5bc48c88b) | 19,670 | 14,912 | 1（0） | 0 | 0 | 0 | 14,911 |
| **合计** | **20,826** | **15,889** | **543（167）** | **191** | **2** | **242** | **14,911** |

项目文本按对象号去重为 509 份。按路径用 `splitlines()` 计 295,512 行，单是 LoliAPP 的 `ui/asset/dict.yaml` 与 `jsapi/src/Spell/DictData.h` 就占 129,536 行；行数不是审查深度。复查用 `git ls-tree -r -t -z <修订>`，只数文件时去掉 `-t`。没有把目录、同一对象的多个副本或通用上游计为新增能力。

## Buildroot：配置有直接证据，版本不配套

[该次提交](https://github.com/wyxdlz54188/buildroot/commit/0e864641690acd78d5e770c650b5c1a5bc48c88b) 对 [父树](https://github.com/wyxdlz54188/buildroot/tree/2c643cbfa5dd2dfccf1dac8887cb3515709ad914) 仅新增根目录 `_.config`，注意下划线。完整目录及通用文本另查品牌、框架、板卡和账号标记，未发现另一命中。该差异只限定在父子两提交，不等同于证明父树是官方发布版。

- [配置 415–416 行](https://github.com/wyxdlz54188/buildroot/blob/0e864641690acd78d5e770c650b5c1a5bc48c88b/_.config#L415-L416) 的主机名及欢迎信息明确指向有道词典笔。全文件 5,150 行，1,176 项赋值、2,702 项未选、1,272 行其他。第 3、47–64、240–251、303–305 行分别指向 2021.11.3-dirty、Cortex-A7 / ARMv7-A 硬浮点、uClibc、GCC 10.3.0 和 C++。FFmpeg、ALSA、SQLite、libcurl 等选项是构建意向，不证明固件实际包含库或导出 JSAPI。
- 同树 [Makefile](https://github.com/wyxdlz54188/buildroot/blob/0e864641690acd78d5e770c650b5c1a5bc48c88b/Makefile) 是 2026.02-git。个人站 [Cvitek 文章 94–148 行](https://github.com/wyxdlz54188/wyxdlz54188.github.io/blob/2d9d6ad05640e177eda181fc9132f3aac5e7b154/source/_posts/Cvitek-buildroot.md#L94-L148) 则是 2021.05 与 RISC-V 64 / musl 线索。三者不拼成一个工具链，配置也没有绑定到 SDK 中任一型号。

## 两个应用：从构建输入核到消费端

### miniapp

1. 根包引用本地 `packages/aiot-vue-cli`。[构建入口](https://github.com/langningchen/miniapp/blob/17d3a7e418358118fc74a01ede11561923a3c6e1/packages/aiot-vue-cli/src/cli-actions/build.ts#L3-L26) 顺序为 Rollup、字节码、清单、归档。`steps/qjsc.ts:18–24` 固定 20200705、非大数和模块模式；`manifest.ts:16–26` 只组装名称、版本、标识、图标。声明有字节码选项不等于清单会携带它们。
2. CLI 中 23 处相对 `.js` 导入指向 `src/libs/` 的 `appinfo`、`share`、`helper`、`rollup.config`、`parser`、`common`，树中无对应 `.js` 或同名 `.ts`；根忽略规则含 `libs`。这是固定树缺口，不断言本地生成步骤也缺失。反例：`rawdict_data.hpp` 虽未跟踪，但 `jsapi/CMakeLists.txt:45–63` 有生成依赖，输入 UTF-16 字典解码为 65,105 行。
3. `src/app.json` 六个页面路径均存在；另两份 Vue 是 Loading 和 ToastMessage 组件。AI 四页对应 AI/会话、数据库、异常与请求层；编辑器独立维护光标、选择、缓冲和历史。[软键盘工具](https://github.com/langningchen/miniapp/blob/17d3a7e418358118fc74a01ede11561923a3c6e1/src/utils/softKeyboardUtils.ts#L26-L41) 走页面导航与事件，`softKeyboard.ts:342,436–450` 用私有 IME 候选和词频更新。它与系统文本编辑会话是两种实现，ScanInput 的初始化与释放也非系统键盘契约。

### LoliAPP

1. `ui/src/app.json` 的 26 个页面均找到文件。39 个 Vue 文件中其余 13 个包括面板、计算器按钮和未直接注册的 `reader2.vue`、`update.vue`，不能按文件名统计路由。`ui/src/res/base.js:1–2` 引入 `runtime-timers.js`、`bili-membership.js`，`pages/apps/chaty.vue:645` 也引用前者；固定树均缺。`ui/package.json` 中 6 个测试脚本合计指向 7 个缺失的测试文件，包含键盘与回归项；`test_qqbot_send.mjs` 和 `test_stable_login_chaty.js` 则确实存在。缺件按静态路径判断，未运行第三方脚本。
2. [CMake 186–218 行](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/jsapi/CMakeLists.txt#L186-L218) 按相对路径替换平台实现。`src/bridge.cpp:80–89`、`src_rka/bridge.cpp:77–92`、`src_s6/bridge.cpp:74–86` 分别注册 10、8、7 项。后三项 HttpServer、Camera、McFast 只在基础入口；独立 Audio 只在 RKA 入口。**S6 注册不等于实现可用**：默认 ARM 分支排除 `Spell/*.cpp`，但 [S6 入口第 82 行](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/jsapi/src_s6/bridge.cpp#L82) 仍引用 Spell，树内找到的定义在 `src/Spell/Spell.cpp:1324`。交接需查链接输入与最终符号，未断言构建必败。
3. 两应用 `jsapi/iot-miniapp-sdk/` 同路径 78 文件中 77 个对象一致。唯一差异是 LoliAPP [JQBaseObject.h:101](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/jsapi/iot-miniapp-sdk/include/jqutil_v2/JQBaseObject.h#L101) 增加跨上下文复用的重置方法，未见应用调用；共享目录名不证明宿主支持该扩展。
4. `keyboard.vue:1862–1916`、`shell.vue:1012–1057` 都检查 UUID 和确认字段，示例是启动后挂监听，与[宿主核查](recheck-host.md)之外的系统键盘资料所示先监听顺序不同。外部键盘文档、`keyboard_core.js`、`rime_keyboard_core.js`、Rime 两种方案及 `tools/rime` 的资源清单属于应用层；资源摘要不证明引擎加载。保留 SDK 既有回调隔离，不据个案改关闭参数。
5. 文档逐路径分组：`docs/falcon/official` 115 份（3 份来源导航、112 份页面），去目录与 `.md` 后，94 个与 126 路由快照逐字同名；其余是 `index` 与 17 个 `jsapi/bashi`，镜像缺 `/app/keyboard`。同名不等于同版。其余 23 份：Falcon 总览、QQ 4 份、计算器 5 份、映射 2 份、应用接口与计划 6 份，以及根说明、Weex、Rime 声明、许可和工具说明共 5 份。对 248 处相对 Markdown 引用做 URL 解码和路径归一化后，`docs/falcon/README.md` 仍有设计稿及两处交接报告路径缺失。计划文章、跨应用播控和相册接口不是固件能力表。

### 二进制交叉核查

只读 8 个随树 `.so` 的 ELF 位宽、机器类型、`DT_NEEDED` 与 GNU 版本需求表。下列版本为该文件最高 `GLIBC_*` 需求，非设备版本，也未包含所有传递依赖。

| 文件组 | ELF / libc | 最高需求 |
|---|---|---|
| miniapp 的 `libjsapi_langningchen.so` | ARM32 / `libc.so.6` | 2.4 |
| LoliAPP `bridge`、`bridge_x7`、`mc3d`、`mc3d_x7` | AArch64 / `libc.so.6` | 2.17 |
| `bridge_cvi`、`bridge_s6` | ARM32 / `libc.so.6` | 分别为 2.17、2.36 |
| `bridge_cva` | ARM32 / `libc.so.0` | 无对应 GLIBC 版本项；不据此认定与上述 Buildroot 配置配套 |

## 桌面工具与资料入口

- **paper 对照**：54 个原路径中 53 个对象相同，只有 `src/main.cpp` 变化；另增 `config/config.json`、`include/config.hpp`、`src/config.cpp`。[入口第 34 行](https://github.com/wyxdlz54188/paper/blob/12b7e1d60dbe0a4b5a7644d5db6e22c3a36f7de7/src/main.cpp#L34) 读取相对配置，CMake 通配 `src/*.cpp`。两树工作流、构建文件、其余源码头、17 份依赖头和 6 库分别同对象。用途归入桌面设备管理，不作为 Falcon 模块。
- **PaperP**：12 份 Python 路径全部通过静态 AST 解析（一个空包标记），另有 README、依赖表、忽略规则、4 份问题模板及 1 份工作流。入口、UI、核心与工具分层；未导入模块或执行设备管理流程。工具审查只取结构与工程边界，不评估操作效果。
- **资料**：POSCBBSFILE 只有 GPL v3 许可文本；POSC_qexo 的唯一 YAML 是 Hexo Pages 工作流，另有 4 张图。个人站 24 份 Markdown 为 18 篇文章、3 个独立页、3 个模板。两篇三月文章与词典笔系统访问相关，仅记录资料属性；另见上文 Cvitek 版本对照。站点构建与验证文件不算应用实现。

## 交接

`tree-cf8898f6570fe887 / members`。本次只新增本页；临时裸仓和逐文件清单放在 D 盘临时区，不进入 SDK。未执行第三方构建、设备操作或提交。复核范围限九个固定树，不覆盖其他公开仓、完整历史、其他分支、发行包、运行行为或许可授权。下一步先补齐两应用的实际构建输入，再核对 S6 的 Spell 链接来源与目标库符号版本；[SDK 构建矩阵](multi-framework-build.md) 继续分开选择框架、JS 覆盖和原生目标。
