# 公开仓库增量与同源出包证据（2026-12-21）

对照 12 月 20 日的 [POSC-PMC](sources-posc-community.md)、[ls-jl](sources-lsjl-community.md) 和 [penosext 及成员](sources-penosext-community.md) 台账，**151 个公开仓库按 `owner/name` 比对，新增 0、缺失 0**。本次补证的是仓库与发布附件的区别，以及各型号构建输入的差异。没有新增真机支持结论。

## 盘点范围与漏项

GitHub 匿名 REST 仓库列表响应时间为 2026-12-21 04:35:15–22 UTC。含 fork，组织取 `type=public`，个人取 `type=owner`；仓库按 `full_name` 排序。仓库页和公开成员页均为 `per_page=100&page=1`，均无 `rel=next`。公开成员仅按组织公开列表确定，不从贡献者推断。

| 入口 | 仓库数 | 公开成员与下钻结果 |
|---|---:|---|
| [POSC-PMC](https://api.github.com/orgs/POSC-PMC/repos?type=public&sort=full_name&per_page=100&page=1) | 6 | [公开成员](https://api.github.com/orgs/POSC-PMC/public_members?per_page=100&page=1) 0，未扩展到笔记作者 |
| [ls-jl](https://api.github.com/users/ls-jl/repos?type=owner&sort=full_name&per_page=100&page=1) | 29 | 个人账号，无组织成员集合 |
| [penosext](https://api.github.com/orgs/penosext/repos?type=public&sort=full_name&per_page=100&page=1) | 12 | [公开成员](https://api.github.com/orgs/penosext/public_members?per_page=100&page=1) 3 人，另计下行 |
| 成员自有仓库 | 104 | [langningchen](https://api.github.com/users/langningchen/repos?type=owner&sort=full_name&per_page=100&page=1) 60、[qq112293](https://api.github.com/users/qq112293/repos?type=owner&sort=full_name&per_page=100&page=1) 0、[wyxdlz54188](https://api.github.com/users/wyxdlz54188/repos?type=owner&sort=full_name&per_page=100&page=1) 44 |

以旧快照前的 12 月 20 日 07:40 UTC 为起点筛选 `pushed_at`，命中 [cph-ng](https://github.com/langningchen/cph-ng/blob/59466b2e214c52c988b73a3cf74be97d84c10ccd/README.md) 和 [OpenList-Frontend](https://github.com/wyxdlz54188/OpenList-Frontend/blob/22e3fb828aa51df5d038847a827d37d6ed075281/README.md)。固定修订 README 分别描述 VS Code 竞赛编程助手、文件列表服务前端，未见可用于 Falcon 出包的新增契约。推送时间只用于筛选，不代表默认分支发生变化。

旧台账三项“资料入口待核”已补查递归树，均未截断：[POSCBBSFILE](https://github.com/wyxdlz54188/POSCBBSFILE/tree/6e25d91a6e44d392bc3ed2bd65ba780d10830c3e) 仅 LICENSE；[POSC_qexo](https://github.com/wyxdlz54188/POSC_qexo/tree/a6c4933a0655fac59d95dba85edf9550f4dc6ff1) 9 项、[个人站](https://github.com/wyxdlz54188/wyxdlz54188.github.io/tree/2d9d6ad05640e177eda181fc9132f3aac5e7b154) 43 项，路径未命中 `app.json`、`.vue`、`build.sh`、`CMakeLists` 或 `.amr`。这是目录筛选，不排除站外资料。旧台账中其他 README 缺失、连接未完成及仅看过部分目录的项目仍保留原证据等级；未逐仓重审所有文件、分支和历史。

## 同一份前端不等于同一组附件

[ls-jl/Cloudpan](https://github.com/ls-jl/Cloudpan/tree/29afcd6353f0350a8cbec53e3954884a6c6149da) 与 [penosext/Cloudpan](https://github.com/penosext/Cloudpan/tree/29afcd6353f0350a8cbec53e3954884a6c6149da) 的 HEAD 均为 `29afcd6…`，各 9 个文件（含目录为 11 项）。[前端脚本](https://github.com/ls-jl/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/js/app.js#L142-L163) 在运行时查询 Releases、合并结果并累计附件数。按仓库单独查公开发布页，[ls-jl](https://api.github.com/repos/ls-jl/Cloudpan/releases?per_page=100&page=1) 为 0，[penosext](https://api.github.com/repos/penosext/Cloudpan/releases?per_page=100&page=1) 为 8 个发布、15 个附件，均无下一页。发布记录独立于 Git 提交，固定前端 SHA 不会固定附件。

`PenX7` 仅列 `X7versionInfo.tar.gz`；未见独立 X7 Pro 标签或明确命名的 X7 Pro 附件。离线构建应按目标记录本地输入的来源和摘要，缺少型号证据时保持未配置，不能把 X7 别名映射为 X7 Pro。

## 共享源码，隔离构建输入

[penosext/miniapp](https://github.com/penosext/miniapp/tree/4e6c29215091d6c523f998beb9dd6467587480fe) 仍为 `4e6c292…`，238 个文件（含目录为 288 项）；[langningchen/miniapp](https://github.com/langningchen/miniapp/tree/17d3a7e418358118fc74a01ede11561923a3c6e1) 为 `17d3a7e…`，222 个文件。两者递归树均完整，以下五份工作流来自组织 fork，不归于个人仓库。

| 工作流 | 工具链标签 | 各自的版本输入 |
|---|---|---|
| [X7](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_x7.yml#L11-L12)、[P5](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_p5.yml#L11-L12) | AArch64 / glibc | `X7versionInfo.tar.gz`、`versionInfo_p5.tar.gz` |
| [X5](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_x5.yml#L11-L12)、[S6P](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_S6P.yml#L11-L12) | ARMv7 hard-float / glibc | `X5versionInfo.tar.gz`、`S6PversionInfo.tar.gz` |
| [A6P](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_a6p.yml#L11-L12) | ARMv7 hard-float / uClibc | `A6PversionInfo.tar.gz` |

[构建脚本](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/tools/build.sh#L252-L318) 将同名原生库复制到 `ui/libs`，分发文件名取自交叉编译器前缀。若在同一目录连续出包，同工具链的不同型号可能重名，旧库也可能残留。每个目标应有独立暂存目录、原生依赖集合及含目标标识的输出路径；仅按 CPU 或工具链分目录仍会合并 X7/P5、X5/S6P。

[DictionaryPen-Notes](https://github.com/POSC-PMC/DictionaryPen-Notes/tree/1e4dbeb705cd9ffc4c532c2302447e01426b2332) 仍为 `1e4dbeb…`，完整树 47 个文件。[YDX7P 作者记录](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/HuaYuCastle/YDX7P/应用开发踩坑总汇.md#L6) 的 936×280 逻辑画布与 270° 视口是该样本的显示线索，不决定原生 ABI、触控映射或 QuickJS 字节码版本。显示与输入应单独配置，按目标固件验证。

本轮只读取公开元数据和选定文本，未下载或解包发布附件、运行上游构建或连接设备。工具链标签不证明实际 ELF、加载器、符号版本或宿主导出匹配；离线包检查和真机启动、显示、触控仍须分别记录。
