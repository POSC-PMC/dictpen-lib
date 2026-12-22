# 公开成员及词典笔仓库复核 · 2026-12-22

**3 名公开成员，105 个自有公开仓库（含 fork）。** 初筛得到 2 个 Falcon 应用、3 个设备管理工具及 1 个含资料的个人站；逐文件补查还发现 [Buildroot 的词典笔配置](https://github.com/wyxdlz54188/buildroot/blob/0e864641690acd78d5e770c650b5c1a5bc48c88b/_.config)，按配置关联另列。新增仓库为 Anki 数据包。未据此推断新型号的固件 API。

## 计划与审查单

- [x] 对照 [POSC-PMC](sources-posc-community.md)、[penosext](sources-penosext-community.md#公开成员的直接相关仓库)、[ls-jl](sources-lsjl-community.md) 及本机 `build/community-fusion/` 旧缓存。先判定账号类型，再查公开成员、个人仓库、缺失资料与版本。
- [x] 以匿名 GitHub REST、公开 Git 引用和固定修订文本区分清单、源代码、上游自述与本地推论。验收为清单计数可对账、逐仓证据可定位、未核事项明确。
- [x] 仅新增本页。设备 profile 未指定，无真机验收；组织自身仓库和个人账号 ls-jl 的逐仓复核由并行任务负责。未改运行时代码，不由贡献者、关注者或 fork 推断成员。

## 在线覆盖与增量

查询每页 100 项，所有成功列表都小于 100 且无下一页 Link，个人仓数同时与用户资料 `public_repos` 相符。只看公开可见集合，不递归其他组织。

| 入口 | 旧 → 新 | 判定 |
|---|---:|---|
| [POSC-PMC 公开成员](https://api.github.com/orgs/POSC-PMC/public_members?per_page=100) | 0 → 0 | 没有可沿此关系继续枚举的账号；不代表组织无人 |
| [penosext 公开成员](https://api.github.com/orgs/penosext/public_members?per_page=100) | 3 → 3 | 下列三人，名单未变 |
| [langningchen](https://api.github.com/users/langningchen/repos?type=owner&per_page=100&page=1) | 60 → 61 | 新增 [jishiyu-anki](https://github.com/langningchen/jishiyu-anki/blob/b700b726b1729533026ba631a2d6895e5b389aff/README.md)，词汇数据包，未见词典笔应用契约 |
| [qq112293](https://api.github.com/users/qq112293/repos?type=owner&per_page=100&page=1) | 0 → 0 | 无公开仓库 |
| [wyxdlz54188](https://api.github.com/users/wyxdlz54188/repos?type=owner&per_page=100&page=1) | 44 → 44 | 个人站补证见下 |
| [ls-jl 类型](https://api.github.com/users/ls-jl) / [个人仓库](https://api.github.com/users/ls-jl/repos?type=owner&per_page=100&page=1) | 29 → 29 | `User`，组织成员接口 404，成员关系 N/A；29 仓独立统计，不加到 105 |

旧表 104 仓中 88 份 README 已取得、11 仓无标准根 README、5 次连接未完成。后五项本次均取得：langningchen 的 Achieve3000Download、ankiweb-ng、clipboard、Communication 为 `HEAD/README.md`，另一个 [Captcha/README](https://github.com/langningchen/Captcha/blob/dc35555a61de663afd11934063412b9915d2a994/README) 只有徽章。连同新增仓，累计 **94 份取得 + 11 项旧缺口 = 105**；不是本轮重取 94 份。补查 cph-ng、langningchen 同名仓 README 均未命中设备关键词；OpenList-Frontend 当前树为前端项目。旧缺口中重点三仓已按树复核，其余八仓未逐树排除。

## 固定修订逐仓核对

以下五仓及下一节三仓的默认 HEAD 与旧记录相同，递归树均 `truncated=false`。条目数包含目录，并非逐行审计数。两个应用的包配置都写 `quickjs.version=20200705`、`bigNum=false`，这是构建声明，不证明某台设备能加载字节码。

| 项目 / 固定修订 | 树项 | 证据及处置 |
|---|---:|---|
| [langningchen/miniapp](https://github.com/langningchen/miniapp/blob/17d3a7e418358118fc74a01ede11561923a3c6e1/package.json#L1-L14) | 267 | toolbox 0.0.1；[JSAPI.cpp:28–41](https://github.com/langningchen/miniapp/blob/17d3a7e418358118fc74a01ede11561923a3c6e1/jsapi/src/JSAPI.cpp#L28-L41) 注册 `langningchen`，实导出 AI、IME、ScanInput。GPL 系列，取接口事实。 |
| [wyxdlz54188/LoliAPP](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/ui/package.json#L1-L14) | 680 | 维护分支 2.2.1，非官方原线。版本生成、输入依赖见下；未确认根许可，不移植代码。 |
| [langningchen/paper](https://github.com/langningchen/paper/blob/46a2251e5e894f3b589fabe62dc4dec7c67dc15b/CMakeLists.txt#L1-L2) | 63 | 旧 README 判为设备管理工具，构建声明为独立 C++ 工程，GPL-3.0，旧表标 archived；非 Falcon 接口。 |
| [wyxdlz54188/paper](https://github.com/wyxdlz54188/paper/blob/12b7e1d60dbe0a4b5a7644d5db6e22c3a36f7de7/CMakeLists.txt#L1-L2) | 67 | 同名 C++ 工程的 fork，含 config 目录，GPL-3.0；独立修订不重复计作运行时能力。 |
| [wyxdlz54188/PaperP](https://github.com/wyxdlz54188/PaperP/tree/f0e72ebd6f0d9e6387de5ea670bb4d0d445c734c) | 26 | README 自述 Python 版，树与 requirements.txt 为独立工具工程；根许可未确认。三项工具只复核用途和项目结构，不审设备操作逻辑。 |

### 旧表待核的三个资料入口

- [POSCBBSFILE](https://github.com/wyxdlz54188/POSCBBSFILE/tree/6e25d91a6e44d392bc3ed2bd65ba780d10830c3e)：1 项，仅 LICENSE，无应用源码。
- [POSC_qexo](https://github.com/wyxdlz54188/POSC_qexo/tree/a6c4933a0655fac59d95dba85edf9550f4dc6ff1)：9 项，目录、PNG 和一份 YAML；按文件清单未见应用工程，不据图片推断能力。
- [wyxdlz54188.github.io](https://github.com/wyxdlz54188/wyxdlz54188.github.io/tree/2d9d6ad05640e177eda181fc9132f3aac5e7b154/source/_posts)：43 项。筛 `source/` 下 Markdown，`2025_03_07_20_40.md` 与 `2025_3_10_6_42_00.md` 明确是词典笔系统访问资料，记资料关联而非应用实现。`Cvitek-buildroot.md` 的 `youdao` 命中来自构建路径；[同账号 buildroot 的 README](https://github.com/wyxdlz54188/buildroot/blob/0e864641690acd78d5e770c650b5c1a5bc48c88b/README) 只说明通用嵌入式构建工具，缺少文章与该修订的绑定证据。未将其列为新移植目标。

## 可融合证据与反例

1. **校验实际导出，不按模块名合并。** 本机缓存 `penosext/text/{langningchen--miniapp,penosext--miniapp,penosext--miniapp-template}/jsapi/src/JSAPI.cpp` 分别见 30–33、21–26、40–47 行。组织 fork 同名却多出 Shell、Update；模板的 `custom` 示例导出被注释。建议预检按目标、包修订、模块和必需导出逐项比对；同名缺导出应报缺项，模板注释不算能力。
2. **区分版本输入和生成结果。** [README:14–20](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/README.md#L14-L20) 称 `nowVersion` 为源，且正文 AppID 尾号 2；当前包尾号 1。[生成器](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/tools/generate_ui_version.js#L5-L38) 实际读取包的 `pkg.version`，写入 [version.js](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/ui/src/res/version.js#L1)，现值均为 2.2.1；[包装脚本](https://github.com/wyxdlz54188/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/tools/with_generated_version.js) 在 `finally` 还原原文件。建议目标独立 staging，校验生成版本、AppID、AMR 文件名与最终 manifest；并发构建不共享可写源文件。冲突按实际构建输入与产物核实，尚无产物证据。
3. **外部键盘不等于系统 IME。** LoliAPP `docs/键盘接入-极简指南.md:1–18` 的协议 v2 要求应用 ≥1.22.9 且服务运行。只提取“可选依赖缺失、取消、超时、卸载后结果”四类测试场景，不绑定应用地址或包名。ls-jl 缓存 `WPE4YDPv2/src/utils/keyboard-bridge.js:338–366` 有多类定时器清理，`2048forYDP/src/base-page.js:79–84` 有定时器回收；清 timer 本身不证明异步等待已结算。

## Handoff

本页是初筛，后续[逐文件补查](recheck-member-files.md)已覆盖含 Buildroot 在内的九棵固定树。105 是成员仓分类总数，不是候选仓深读数。非候选仓源码、非默认分支、发行包与固件运行未作全面核验。初筛只读旧缓存，未复制第三方源码；回滚仅撤销本页，无设备或上游操作。
