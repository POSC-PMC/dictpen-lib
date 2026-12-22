# 同源分包交接 · 2026-12-22

[计划与审查单](plan-unified-matrix.md) · [七目标示例](../examples/multi-framework/README.md) · [配置说明](multi-framework-build.md)

**一个页面、一个计数逻辑，五个 Falcon 包和两个 OpenFalcon 包。** 设备目标选择入口、资源和 SDK 映射，不在业务页面按机型分支。七个目标是构建配置，不是七台实机。

## 基线与使用

隔离工作树基于 `ad74de8`。核对 Git tree：`7410150` 与主线 #3 的 `a9881d7` 相同，`24dfdf7` 与 #11 的 `ad74de8` 相同。原工作区变更及新增的 93 个实现、示例、测试和 make 路径在主线均有对应项；同名差异保留主线的模块元数据、主机专用功能隔离及原生回执校验。不把已 squash 的旧分支再合并一次。

按示例配置三个本机编译工具路径。SDK 根使用锁定依赖，设置 `PENSDK_NODE18` 和 `PENSDK_AIOT_CLI` 后执行：

```sh
node node_modules/typescript/bin/tsc --noEmit
node node_modules/typescript/bin/tsc
node --test --test-concurrency=1 "test/*.test.*"
node dist/cli/index.js build examples/multi-framework --all
```

原配置无需拆分。要隔离入口，把 `build.inputs` 中的整个 `src` 换成共享子路径，各目标在 `extraInputs` 中声明入口和附加资源。两者不能互相覆盖。OpenFalcon 可单独选择逻辑 `designHeight`；源清单仍保留项目默认高度。输入摘要区分共享文件和附加文件，包摘要覆盖各自最终 AMR。失败目标保留旧包，因此只接受本次成功命令对应的回执，不能直接发布目录里的全部文件。

## 来源复核

以实际可见范围为准。仓库列表、固定提交和目录是覆盖证据；按任务选读的正文、源码与发布记录是语义证据。同提交复用先前核查，不代表每个文件、依赖、标签、历史分支或二进制都逐行审过。

| 公开来源 | 本轮结论 |
|---|---|
| [POSC-PMC](audit-posc.md) | 6 仓。SDK 示例原先固定旧工具；新版本单独验出分块缺失也可能通过的反例，已在本地构建器补查。 |
| [ls-jl](audit-ls.md) | 29 仓。默认提交未变，核对 4 条发布和 34 个附件；区分依赖、应用与主线版本。大型镜像缺少纯净基线的边界见专项记录。 |
| [penosext](audit-pen.md) | 12 仓，39 条发布、60 个附件。X7 Pro 资料以 Cloudpan 优先，再看组织 miniapp 与 SDK；没有把 X7 附件当作 X7 Pro 输入。 |
| [公开成员](audit-members.md) | 106 仓。含一个新增手机项目；原九棵候选树修订相同，未据此扩大机型声明。 |
| [文档站](https://docs.posc.net/) | 限同站、禁重定向，遍历链接得到 125 页非空正文，共 211,642 字符。与本轮前快照逐页比对，路由和正文均未变；另一个邮件保护链接非正文。沿用[工程实践](recheck-practice.md)、[UI](recheck-ui.md)、[宿主](recheck-host.md)分层结论。不含隐藏路由、站外载荷或图片。 |

扩展核查仅作汇总，不发布非公开成员关系、原始清单、站点正文、私有源码或仓库定位信息。上述 153 仓之外另筛查 337 个公开项目，331 棵非空树、4 空仓；**2 个内容接口分别返回 HTTP 403、451，未取得修订与内容**，经确认保留缺口合并。共计列出 490 个公开项目，484 个有可核对的非空提交。未据不可见内容判定兼容。

## 离线验收

本次代码和示例修订 `83b24c0bf4d07f1236d31c3aa2ba659a324b4672`（合并前）。Node 24.18.1、TypeScript 7.0.2；Windows pnpm 启动器出现 Node-API 错误，按上列命令直接调用项目编译器和测试入口。Node 18.20.8 在与 SDK 同一盘符时，完整测试 **385 通过、0 失败、0 跳过**。测试覆盖路径冲突、共享输入漂移、错误高度、两模式缺块、单字节 BC5、源码混入字节码、归档内容被替换、路径不规范及失败保留旧包。

旧 Falcon 1.0.32 使用已有 resolver 修订，不作为干净 npm 安装证明。GitHub Falcon 1.0.32 固定 `16f6c34250d0fbadd7c8a4db050b73592cc437dd`；OpenFalcon-SDK 固定 `81c03be288479e7af3b9f4fa3b7deb4f5656c11b`，Vite 6.4.6，独立重编工具包的方式与 12 项上游测试见[平台复核](audit-posc.md)。

**示例组**：七份回执均指向该干净提交，版本 `1.0.0`，AppID 依表格顺序为 `8000000000000960` 至 `8000000000000966`。独立复算共享输入 SHA-256 `fe329ac798f22959cf1b5f6a4f7e53c5e5e93a053bf0eb49c176e6c0ac229960`；两套附加输入不同。同批次按目标逐一核对文件名、清单身份、版本、归档 CRC、重复路径、最终包 SHA-256、工具修订及指定入口。原厂按证书逐文件复算长度与 MD5，OpenFalcon 核对根 BC1、实际动态分块与入口引用、源码或 BC5 模式。下表列本次包摘要前 16 位；完整值在本地回执中，重新打包容器字节可变。

| 目标 | 验收点 | AMR SHA-256 前缀 |
|---|---|---|
| arm-falcon | 旧链 ARM | `c65d5905ba6397da` |
| arm64-falcon | 旧链 AArch64 | `63f85cda814116a9` |
| arm64-openfalcon | BC5，逻辑高度 280，独立页面分块 | `c4f2c422d4390753` |
| arm-openfalcon-source | 源码，逻辑高度 254，独立页面分块 | `9c0701f760ff4ebf` |
| modern | GitHub Falcon，已开启 TS 支持 | `1cce3c2a59e8a3fa` |
| a6p-falcon | 指定 storage 覆盖 | `f43f28b911985f33` |
| x7p-falcon | 指定 core 覆盖 | `6e126eadb4bfeb73` |

**SDK 消费组**：在忽略目录副本中从共享计数模块调用 `core.createPenSDK().supports('test.absent')`，原厂入口用动态属性访问 `core`、`storage` 命名空间以保留实际实现。七包再次独立通过上述内容检查，输入摘要为 `c9d6179269bd6ecaa2f8d54174480728b4234e0ae8640d51558c2e8f2e78f514`。静态检查七包均含消费侧与 SDK 特征字符串，均无两处 SDK 裸导入或暂存映射；`falcon-object` 仅见于 A6P，`x7p` 仅见于 X7P。该副本不属于 Git 源码，不凭 Git 状态推断其输入。两组均无 native 库。

## 边界与回滚

尚未验证原厂主题和图标（示例编译时有缺失警告）、固件字节码反序列化、页面求值、显示与实际触控。未安装或改动设备；没有设备备份或恢复需求。后续每台设备先核固件画像和独立 AppID，准备本地快照，串行验证启动、日志、唯一截图、触控标定和至少两次进退。原厂提示入口不代表 OpenFalcon 业务兼容。

应用退回旧矩阵时，将各入口并回共享输入、移除 `extraInputs` 和目标 `designHeight`，同步恢复原有 OpenFalcon 清单、静态导入入口和工具修订。仓库回滚通过新 PR 撤销本次 squash 提交，不重写主线或覆盖开发者工作树。
