# POSC-PMC 公开仓库增量与多框架打包复核（2026-12-22，上海时间）

**6 仓齐全，只有 dictpen-lib 的默认分支变化。** 与同日[上一轮台账](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/docs/recheck-posc.md)相比，新增 83 个文件路径。OpenFalcon-SDK 仍是 `81c03be`，但 dictpen-lib 上游示例仍固定旧版 `b6b0ad5`。这次以新修订独立打出源码和 BC5 两种动态分块 AMR。**两种包缺少被引用的分块时，上游验包器都返回成功且没有警告。** 验收应另查分块清单和加载行为。

## 覆盖与证据口径

计划是先按组织列全公开仓和 fork，再取默认分支完整提交、递归树、发布与标签；同 SHA 复用旧语义审查，变化和旧缺口单独取证；最后在忽略目录重编工具并验证归档，不指定设备 profile，不操作设备。下表固定 GitHub 提交，文件数按路径计，非全仓去重后的对象数。

| 仓库 / 默认分支 | 上一轮 → 本轮 | blob 路径 | 本轮核对点 |
|---|---|---:|---|
| [DictionaryPen-Notes](https://github.com/POSC-PMC/DictionaryPen-Notes/tree/1e4dbeb705cd9ffc4c532c2302447e01426b2332) / main | 1e4dbeb → 同 | 47 | 沿用 45 份笔记、2 张表的来源边界。相同逻辑尺寸不证明 libc 一致，作者观察不算本轮实测。 |
| [dictpen-lib](https://github.com/POSC-PMC/dictpen-lib/tree/ad74de876e4b79a71674262b6364f080146434c4) / main | 30c4836 → ad74de8 | 227 | 新增 3 提交；全树正文与公开 blob 匹配，重点复核构建器、适配器和七目标示例。 |
| [OpenFalcon](https://github.com/POSC-PMC/OpenFalcon/tree/93859065a18f694a47cb6c19277b58037af7c8e1) / main | 9385906 → 同 | 326 | 重取十份 stock JSON；对比 SDK 的七项字段、三项预算及两项名称。 |
| [OpenFalcon-SDK](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/81c03be288479e7af3b9f4fa3b7deb4f5656c11b) / main | 81c03be → 同 | 154 | 154 项原始字节均匹配，含仓内 WASM；重编五包，测试及实包结果见下。 |
| [OpenPenOS](https://github.com/POSC-PMC/OpenPenOS/tree/137c6b122f6844f32a44be3303d31037e2cf186e) / main | 137c6b1 → 同 | 120 | 核对契约脚本与 `openfalcon` gitlink，后者仍指向表内 `9385906`。 |
| [piliplus-openfalcon](https://github.com/POSC-PMC/piliplus-openfalcon/tree/0c80c81a90af6e506443b761a2c610b4f60524c6) / openfalcon，fork | 0c80c81 → 同 | 2,143 | 重核 Flutter 清单；沿用旧表 443 项 `ports` 比较结果，不重算为本轮新审。 |

- 通过 `gh api` 分页读取[公开仓库](https://api.github.com/orgs/POSC-PMC/repos?type=public&per_page=100)，6 个唯一名称与组织 `public_repos` 相符，含 1 个 fork，未见归档仓。[公开成员](https://api.github.com/orgs/POSC-PMC/public_members?per_page=100)为 0，不代表组织无人。每仓分别查 `branches/{default_branch}` 和 `git/trees/{sha}?recursive=1`；六棵树均 `truncated=false`，**2,934 → 3,017 个 blob 路径**。另有 2 个 gitlink，除上表所列，dictpen-lib 的 `third_party/iot_miniapp_sdk` 指向 `9bf0d004ed0684c63cea2314ab472980a2f99df3`，均不递归计数。
- 对六仓分别分页查 `releases?per_page=100`（排除草稿、包含预发布）和 `tags?per_page=100`，**每仓均为 0 个公开 GitHub Release、0 个标签**。提交标题、包内版本、站点文档和 npm/pub.dev 发布不是 GitHub Release；未查私有内容、非默认分支全史或制品仓。
- 对 dictpen-lib 的本地同提交 Git 归档和本轮 SDK checkout，逐文件按原字节计算 Git blob ID 并与 API 清单核对。另核对十份 stock、契约脚本和 fork 清单；**本轮独立比对 227 + 154 + 10 + 1 + 1 = 393 项**。其余按精确同 SHA 复用旧结论，非 3,017 项逐行深审。未重审第三方许可或复测原作者设备。

## 唯一变化仓及框架边界

[30c4836…ad74de8](https://github.com/POSC-PMC/dictpen-lib/compare/30c4836e1afd9cea7aa6f7b1488d0a4a6a95f520...ad74de876e4b79a71674262b6364f080146434c4) 领先 3、落后 0，110 个变更路径（83 新增、27 修改），其中 `features` 33、`test` 30、`docs` 23、`examples` 11、`cli` 8、`make` 2、根文件 3。按提交看，[#9](https://github.com/POSC-PMC/dictpen-lib/commit/9f43cbf71c588f7448614c0f7133e0cda164c63b) 增加原厂小程序有界诊断和逻辑尺寸，[#10](https://github.com/POSC-PMC/dictpen-lib/commit/2b6c1ccf46c6e77519c4ed1b6b5acc34d32f32be) 增加 X7 Pro 首装查重、验包及显式启动，[#11](https://github.com/POSC-PMC/dictpen-lib/commit/ad74de876e4b79a71674262b6364f080146434c4) 纳入同源构建、运行时适配和可选原生网络。新仓内也包含上一轮台账，不能作为第二份独立验证。

1. **两种框架，三条构建路径。** [七目标示例](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/examples/multi-framework/dictpen-lib.example.json#L1-L76) 的五个 Falcon 目标含四个旧链和一个 GitHub 版 `modern`；另两个 OpenFalcon 目标是源码与 BC5。共享 `core/http`，再按目标选 `storage` 或 `openfalcon`。`modern` 是编译器选择，不是第三种运行时；ARM/ARM64 标签也不代表实际编入 native。示例中两个 OpenFalcon 的 `toolchainRevision` 均为 `b6b0ad5`，复跑本次版本需同时指定新 checkout 和完整 SHA。
2. **工具链与运行时分开。** [目标检查](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/cli/build.ts#L178-L220) 要求 OpenFalcon 有完整修订、入口、清单、明确源码策略和最低 API，排除 native 字段与功能；[worker](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/cli/openfalcon-build.ts#L20-L63) 查 Git、包名及版本，直接导入 Vite、插件、verifier。`git diff` 不校验被忽略的 `node_modules` 或 `dist`。运行时 [adapter](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/features/openfalcon/universal/openfalcon.ts#L98-L131) 显式接收宿主模块，无查询方法时返回 `null`；声明能力不等于已调用成功。
3. **归档格式相同不代表宿主相同。** [PiliPlus 清单](https://github.com/POSC-PMC/piliplus-openfalcon/blob/0c80c81a90af6e506443b761a2c610b4f60524c6/manifest.json#L10-L17) 的 `flutter-v1`、`of_flutter/`、`runtime.flutter.v1` 与 `addon.media.mpv.v1` 是另一套入口和依赖。SDK [verifier](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/cli/src/verify-amr.ts#L194-L248) 分支识别 Flutter、native game 和 QuickJS；dictpen-lib 此版 [worker](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/cli/openfalcon-build.ts#L79-L95) 仅走 QuickJS。不能把上游 verifier 的包类型覆盖当作本地构建支持。

## 预设复核：显示名称也不是选择键

按 [OpenPenOS 检查脚本](https://github.com/POSC-PMC/OpenPenOS/blob/137c6b122f6844f32a44be3303d31037e2cf186e/scripts/check-contracts.sh#L170-L214) 的映射独立比对 [SDK 预设](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/cli/src/presets.ts#L18-L159) 与 [stock](https://github.com/POSC-PMC/OpenFalcon/tree/93859065a18f694a47cb6c19277b58037af7c8e1/profiles)。只复核对应规则，未运行整套 OS CI。

- 10/10 的 id、boardId、platformId、宽高、左手模式及 tier 匹配。按堆、空闲后台数、图片缓存 MiB 对照，仅 `r3/x5/x6pro_cv1826` 三者一致，另七份不同；六份以 bytes 记录缓存。X7 Pro SDK 为 `96/12/40`，stock 为 `48/3/24`。上游[硬件尺寸测试](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/cli/test/win32-compat.test.mjs#L119-L124)只断言 R3 和 P5，不覆盖十份预算。
- `deviceModel` 逐字不同 **9/10**（仅 X7 Pro 相同），`shortModel` 不同 **1/10**。SDK 给 CV1826 的短名加 `Gen1`，而 [CV1826 stock](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/profiles/youdao-x6pro-stock.json#L2-L6) 和 [RK3562 stock](https://github.com/POSC-PMC/OpenFalcon/blob/93859065a18f694a47cb6c19277b58037af7c8e1/profiles/youdao-x6pro-rk3562-stock.json#L2-L6) 同名，且同 `youdao-x6pro / melon_platform / 960×266`。应显式选择 profile；显示名不参与 ABI 推断。
- SDK 与运行时的 `openfalcon_game.h` 分别位于 `native/include/` 与 `include/openfalcon/`，Git blob 同为 `8da68ac092c9df00783d385dc73d9dd16f226323`；`glibc_229_compat.cpp` 分别位于 `native/compat/` 与 `src/platform/`，同为 `74ccf8b9f3c6db6b4439e1d988250444c30e2797`。文件一致不代表任何设备的 loader 或 ABI 已通过。

## SDK 实包与反例

独立检出 `81c03be288479e7af3b9f4fa3b7deb4f5656c11b`，Node 24.18.1。pnpm 11.28.2 的冻结安装在 exFAT 创建工程链接时报 `EISDIR`，**未记为安装成功**。复用同锁 `b6b0ad5` 工具缓存的第三方依赖，排除旧 `@openfalcon`、`.pnpm` 和 `.bin`，核对 11 个关键依赖版本，包括 TypeScript 5.9.3、Vite 6.4.6、Resvg 2.6.2。按原 tsconfig 顺序重编 `types → sdk → vite-plugin → ui → cli`，逐包复制本次 `package.json` 和 `dist` 代替 workspace 链接，插件另按原构建脚本复制仓内 WASM。Git 工作树干净；上游 `node --test` **12/12 通过，0 跳过**。未逐包重验第三方 tarball 或从 C 重建 WASM。

- `pnpm-lock.yaml` SHA-256：`1776ce19609e33d3578da55c2bc40364384badc92b8193c43d66cfbc5dd797bb`
- `qjs-bc5.wasm` SHA-256：`122d519fd391abb0d3cfd386363640f3bddb168f19a4ddc82fa983b90633480e`

独立最小应用 `org.example.posc.smoke` / `1.0.0`，入口导出 `load = () => import('./page.js')`，显式 `codeSplitting:true`、`OPENFALCON_DEV=0`。按 [插件分块规则](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/vite-plugin/src/index.ts#L243-L263) 调用 Vite 后独立打包，再调 `verifyAmr` 并由 Python ZIP 核对 CRC、重复项和模式。两个包均 **7 文件，0 错误，0 警告**：清单、根目录两份 JS 与两份 BC1 提示入口、业务入口和一个哈希分块。逻辑入口均为 `of_app/app.js`，BC5 包的两个业务文件实际带 `.bin` 且首字节均为 `05`。这是插件实包，不是完整 SDK 七目标构建。

| 模式 | 本次字节数 | 本次 AMR SHA-256 |
|---|---:|---|
| 源码 | 3,700 | `5ecd5a8c2e4adb9fd20898a94425fbc990dd71da88b718dc043a37dc80d4c712` |
| BC5 | 3,790 | `dc0cf6c1843efb44620dd8c0145494e4e9d79b9e4c6839106c831fb87d3c356a` |

从两份正常输出分别复制、单独改变一项后重打包，仅测试上游 `verifyAmr`，未执行其中代码：

| 反例 | 数量 | 实测返回 |
|---|---:|---|
| BC5 业务分块为空，或首字节改为 `01` | 2 | 均 `ok=false`，错误定位到分块路径 |
| BC5 业务目录多一个 `.js` | 1 | `ok=true` 且有警告 |
| BC5 缺分块、分块只有单字节 `05`、多一个 `.js.map` | 3 | 均 `ok=true`，无警告 |
| 源码缺分块、业务入口为空、多一个 `.js.bin` | 3 | 均 `ok=true`，无警告 |

[dictpen-lib 打包前检查](https://github.com/POSC-PMC/dictpen-lib/blob/ad74de876e4b79a71674262b6364f080146434c4/cli/openfalcon-build.ts#L146-L186) 已额外要求源码入口非空，并阻止 BC5 混入 `.js` 和 `.js.map`。**剩余缺口**：用构建器生成的入口与分块列表对照最终包，避免只遍历现存文件；源码模式也查混入的旧字节码。完整性、目标 QuickJS 反序列化、模块求值和页面可见分别验收。本轮未操作设备，不声称启动、触控、音视频、退出重入或性能通过。审查材料为手工文稿，工具树、缓存和 AMR 均留在忽略目录，不是源码依赖。
