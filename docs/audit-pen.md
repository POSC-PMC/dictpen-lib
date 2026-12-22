# penosext：五条构建工作流与三个已发布目标

2026-12-22（上海时间）用 `gh api --paginate` 核对[组织公开仓库](https://api.github.com/orgs/penosext/repos?type=public&per_page=100)、各默认分支提交、递归树及逐个发布的附件列表。**12 仓（含 3 个 fork）与[逐仓台账](recheck-pen.md)的完整 SHA、叶节点数逐一一致**，12 树未截断，共 4,975 项。沿用原源码审阅，重点补查发布标签、构建输入和依赖锁。

| 仓库 | 默认分支 HEAD（前 12 位） | 发布 / 附件 |
|---|---|---:|
| [Cloudpan](https://github.com/penosext/Cloudpan/releases) | `29afcd6353f0` | 8 / 15 |
| [miniapp](https://github.com/penosext/miniapp/releases)（fork） | `4e6c29215091` | 21 / 32 |
| [aiot-vue-cli](https://github.com/penosext/aiot-vue-cli/releases/tag/old) | `16f6c34250d0` | 1 / 1 |
| [dictpen-vm](https://github.com/penosext/dictpen-vm/releases) | `8af628c975ff` | 9 / 12 |

其余 8 仓均为 0 / 0：miniapp-template（fork）、miniapp-app-template、miniapp-package-template、apftool-rs（fork）、AliOS-Things、youdao-pen-loli、YDpen-3rd-applist、penosext.github.io。合计 **39 个发布（含 10 个预发布）、60 个上传附件、59 个不同的 API SHA-256**；[miniapp 1.2.0](https://github.com/penosext/miniapp/releases/tag/1.2.0) 的两个不同文件名共用同一摘要。未计自动源码包，未下载附件或独立验算其内容。

## 对多目标 SDK 的影响

1. **锁定输入，不从机名推断 ABI。** [五个工作流](https://github.com/penosext/miniapp/tree/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows) 的 10 个 Cloudpan URL 全部匹配发布附件，去重后是 5 份版本资料和 3 套工具链。X7/P5 共用 AArch64 glibc，X5/S6P 共用 ARMv7 glibc，A6P 用 ARMv7 uClibc。[PenX7](https://github.com/penosext/Cloudpan/releases/tag/PenX7) 仅有 `X7versionInfo.tar.gz`（949,999 字节），没有 X7 Pro 对应证据。保留独立 `jsTarget` 与 `requiredJsOverrides`，不可把 X7 资料当作 X7P 输入。
2. **区分 CI 声明、发布和实测。** [miniapp 1.2.11](https://github.com/penosext/miniapp/releases/tag/1.2.11) 仅列 A6P、S6P、X5 三包，全部 32 个 AMR 文件名均未标 X7 或 P5。[标签到 HEAD](https://github.com/penosext/miniapp/compare/a7680bd9d880b943b796ad1f249e889fd3f9baa9...4e6c29215091d6c523f998beb9dd6467587480fe) 相差 10 次提交，仅变动 4 个工作流：新增 X7/P5，X5 工具链从 2024.02 换至 2018.11，S6P 停定时触发。五条工作流均上传临时 artifact，允许缺包；不据此新增兼容目标。
3. **把版本与目标错配写成离线回归。** [构建脚本](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/tools/build.sh#L238-L318) 取首个工具链目录，按编译器前缀命名，两个共享工具链的目标在同一输出目录可能重名。[更新页](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/ui/src/pages/update/update.ts#L466-L491) 精确匹配失败后放宽版本；[1.2.10.2](https://github.com/penosext/miniapp/releases/tag/1.2.10.2) 中 S6P 文件名却为 `miniapp_s6p_v2.10.2.amr`。建议用这两类样本验证独立 staging、按目标归档及包内版本与回执一致，缺目标或版本不符时直接报错。文件名冲突不证明包内版本错误。
4. **同版本不同来源。** CLI `old` 指向 [1dee7719](https://github.com/penosext/aiot-vue-cli/tree/1dee771914ed32cf9e4a522dcb14216444dcaf44)，附件为 `aiot-vue-cli-1.0.32.tgz`。与默认分支 `feat/modernize-ts-vue3` 三点比较返回无共同祖先；独立比树为 108 同、23 改、10 增、24 删。[当前包](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/package.json) 同为 1.0.32，写 GPL-3.0-only，[锁文件](https://github.com/penosext/aiot-vue-cli/blob/16f6c34250d0fbadd7c8a4db050b73592cc437dd/package-lock.json) 根仍写 MIT，Commander 15.1.0 要求 Node ≥22.12。保留 Git 修订锁与旧链 Node 18 隔离，不据锁文件判定许可或捆绑工具。VM [1.5.0 到 HEAD](https://github.com/penosext/dictpen-vm/compare/905b41ffdf7e40eebc68ebf6e9b09032b1472215...8af628c975ff404a689a21861f01622e2dd301df) 另差 21 次提交、81 个文件，含 P5 配置；复现时分列发布包、源码修订和固件包。

以上是来源核对和验收建议，未构建、运行或连接设备。现有[多框架构建约定](multi-framework-build.md)不变。
