# 同一份源码，多设备、多框架出包

## 共享边界

业务逻辑、数据 schema、协议解析和可兼容的 Vue SFC 放在一份 `src/` 中；框架入口保持为小型适配层。Falcon 的 `$falcon.App` / 页面注册与 OpenFalcon 的 `defineApp` 不是同一个启动契约，不能只换包名。框架专有 UI、native 导入或服务不能通过隐藏按钮变成跨框架代码；先隔离入口和端口，再共享业务。

本轮支持的构建目标以 `build.targets` 的每一项描述一个 **设备 × 框架 × ABI** 组合。目标 ID 用于独立 staging 和产物目录，不从营销型号猜配置。没有设置 framework 的旧配置继续采用 Falcon，避免破坏已有项目。

| 框架 | 主机构建链 | 应用产物 | 当前边界 |
|---|---|---|---|
| `falcon`（默认） | 旧链 Node 18；显式 Git checkout 使用 SDK 主进程同版 Node，两者均为 aiot-vue-cli 1.0.32 | 原有 manifest cert + QuickJS 配置的 AMR | 同一个版本号不能区分两种工具；每个固件单独验证 |
| `openfalcon` | Node >=20 + 显式锁定修订的 OpenFalcon-SDK checkout，Vite plugin 0.1.0 | `of_app` 源码或 BC5、OpenFalcon manifest、原厂提示 stub 的 AMR | 首版只接受纯 JS 应用，不复用原厂 QuickJS native 库；原厂 stub 只显示提示，不能当原厂业务兼容 |
| LVGL、WPE、Flutter、系统移植 | 各自独立 runtime/toolchain | 与上面两类契约不同 | 本轮仅记录来源，不声称已提供这些构建器 |

OpenFalcon 依赖与调用证据见 [构建契约](openfalcon-build-contract.md)，其运行时与原厂差异另见 [POSC 来源](sources-posc-community.md)。源码、BC5 编译、原厂 BC1 stub、设备加载与真实页面分别验收。

## 目标配置

配置仍为消费项目的 `dictpen-lib.json`。以下字段是 SDK 构建配置，不是固件 API：

```json
{
  "features": ["core", "http", "media"],
  "build": {
    "inputs": ["src/pages", "src/counter.js", "tsconfig.json"],
    "targets": {
      "device-arm-falcon": {
        "extraInputs": ["src/app.js", "src/app.json"],
        "framework": "falcon",
        "arch": "arm",
        "quickjs": "20200705",
        "bigNum": false
      },
      "device-arm64-falcon": {
        "extraInputs": ["src/app.js", "src/app.json"],
        "framework": "falcon",
        "arch": "aarch64",
        "quickjs": "20200705",
        "bigNum": false
      },
      "device-arm64-openfalcon": {
        "extraInputs": ["src/openfalcon.js", "manifest.openfalcon.json"],
        "designHeight": 280,
        "framework": "openfalcon",
        "arch": "aarch64",
        "toolchain": "/path/to/built/OpenFalcon-SDK",
        "toolchainRevision": "81c03be288479e7af3b9f4fa3b7deb4f5656c11b",
        "entry": "src/openfalcon.js",
        "manifest": "manifest.openfalcon.json",
        "openSource": false,
        "minApiLevel": 1
      }
    }
  }
}
```

这不是预填的设备兼容表。`arch`、QuickJS、nativeTarget 和目标宿主均需项目依据当前设备证据填写。OpenFalcon 的 `openSource` 必须显式指定：true 保留 `of_app` JavaScript，false 使用上游 BC5 编译器；它不改变根目录为原厂准备的提示 stub。源 manifest 的 openfalcon.designHeight 必须为正数，并来自项目明确的逻辑设计，不由 SDK 用型号填默认值。

`jsTarget` 是可选的 JS 适配选择。原厂 Falcon 兼容旧配置，默认使用目标 ID；OpenFalcon 默认为 `universal`。例如已确认原厂 X7P 契约的目标可填写 `"jsTarget": "x7p"`，已确认 A6P 对象参数存储的原厂目标可填写 `"jsTarget": "a6p"`。这些覆盖不因 OpenFalcon 运行在同一硬件上就自动适用。

每次 staging 生成一个本地 `dictpen-lib` 依赖包，逐已选 feature 解析 `dist/features/<feature>/<jsTarget>/index.js` → `universal/index.js` → 根 `index.js`；public exports 只开放配置中的 features，空清单也生成空 exports，阻止向祖先目录借用其它 SDK。完整编译依赖树只在主机构建暂存目录供相对导入使用，由 bundler 收集实际依赖，不直接把整个 SDK 放进设备包。

**要求精确机型入口**：目标可列 `requiredJsOverrides`，必须是已启用 feature 的无重复子集。非空时必须显式选择非 `universal` 的 `jsTarget`；指定项缺少同名目录入口时该目标报错，不回退。其余模块仍按原顺序选择。回执 `jsEntries` 给出每项相对 `dist/features` 的实际解析路径。这是暂存映射，不证明模块被打进包或调用成功。

在[七目标示例](../examples/multi-framework/dictpen-lib.example.json)中，`a6p-falcon` 要求 `storage` 覆盖，依据[组织工作流](https://github.com/penosext/miniapp/blob/4e6c29215091d6c523f998beb9dd6467587480fe/.github/workflows/build_for_a6p.yml)及[对象存储入口](../features/storage/a6p/index.ts)；`x7p-falcon` 要求 `core` 覆盖，参考[核心标识入口](../features/core/x7p/index.ts)。两者均为纯 JS 离线构建，未将 X7 附件用作 X7P 依赖。

OpenFalcon 使用 Vite 的包 exports 解析；旧 Falcon 使用 Rollup 前置解析。实测旧编译器含本地 resolver 修订，不视为干净 npm 安装验证。见[交接说明](handoff-main.md)。

```sh
pnpm exec dictpen-lib build . --all --node /path/to/node18 --falcon-cli /path/to/aiot-vue-cli/src/cli.js
pnpm exec dictpen-lib build . --target device-arm64-openfalcon
```

OpenFalcon 单独构建不要求 Node 18 或 aiot-vue-cli；主进程 Node 需满足 SDK 的 Node >=22.13 要求，框架 worker 使用当前 Node。`--node` 与 `--falcon-cli` 仅影响旧版 Falcon。OpenFalcon 工具链通过 target.toolchain 指定，可以是绝对路径或消费项目相对路径，必须匹配显式完整 git 修订、所需包名/版本与已构建的 plugin/verifier。SDK 不隐式下载或修改这个 checkout，不执行其有交互/manifest 写入副作用的 CLI 入口。

### 在现有矩阵加入 GitHub 版 Falcon

迁移：Falcon 目标的 `toolchain`、`toolchainRevision`、`typescript` 为保留字段。使用自定义 adapter 的旧项目若曾用这些键透传其他参数，先将自定义值和读取处迁至 `adapterOptions`，旧链不要单设 `typescript: false`。

参考[示例里的 `build.targets.modern`](../examples/multi-framework/dictpen-lib.example.json)，与旧版及 OpenFalcon 目标并列，仍执行上述 `--all`。`toolchain` 指向独立 Git 工作树根（绝对路径或相对消费项目），不是 CLI 脚本或原生交叉编译器。指定完整小写提交号；工作树须干净。

依据[站点 CLI 说明](https://docs.posc.net/practice/aiot-vue-cli)及[实测修订](https://github.com/penosext/aiot-vue-cli/tree/16f6c34250d0fbadd7c8a4db050b73592cc437dd)。在仓库外准备该 checkout，按其锁文件安装含开发依赖的工具（本次 `npm ci --ignore-scripts`）。TS 工程把 `src/**/*.ts` 纳入 tsconfig；`typescript` 缺省为 false。旧版目标不填这三个字段。工具回执记录 Node、版本、Git 版的修订和 TS 开关；Git 检查不覆盖被忽略的依赖目录。上游许可及附加条款见原仓，SDK 不捆绑该编译器。

GitHub 版由 SDK 将已选模块映射到本次暂存目录。不要在 `app.json` 的 `options.alias` 或 `options.external` 自行声明 `dictpen-lib` 及其子路径。若出现 `Unresolved SDK import`，核对共享 `features`、该目标 `extraFeatures` 和代码中的导入路径；不要将 SDK 模块标记为固件内置模块。

## 不复制源码的目标差异

- `extraInputs` 是目标自己的文件或目录列表，保留项目内相对路径，不覆盖共享文件。使用 `/`，不能包含空段、`.`、`..`、符号链接，不能指向构建目录、依赖、根清单等保留位置。和 `build.inputs` 或同目标其他附加项按大小写不敏感比较，父子路径也算冲突。若共享项已有 `src`，先缩成 `src/pages` 等公共路径，再把 `src/app.js` 留给原厂。其他目标可重复选择同一文件。
- `designHeight` 只用于 OpenFalcon，必须为正安全整数。共享源清单仍需有效设计高度；目标值只覆盖本次暂存副本，不根据架构和营销型号推算，实际值见 `tools.designHeight`。现有单清单项目可省略这两个新字段。使用同名自定义 adapter 参数时应先迁移。
- 新版 [Vite 插件](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/81c03be288479e7af3b9f4fa3b7deb4f5656c11b/packages/vite-plugin/src/index.ts#L243-L263)从清单读取 `openfalcon.codeSplitting`。示例通过 `import()` 加载同一 Vue 页面。旧修订的单文件构建不等于验证过多分块，需核对真实产物。

任何原生依赖都要求显式 `build.nativeMode: "package"`、`nativeTarget`、`nativeAbi` 以及匹配目标的预编译库和构建回执，见[原生示例](native-network.md)。CLI 不自动调用 make。`hostOnly: true` 的电脑端模块不参与设备 staging。

- `features` 放所有目标共同依赖；目标 `extraFeatures` 放专属依赖，如原厂追加 `["storage"]`，OpenFalcon 追加 `["openfalcon"]`。两份列表内及之间不能重名；回执 `features` 记录最终导出，选了 `nativeTarget` 时也记录该字段。它们说明可导入的模块，不说明实际调用或固件支持。专属导入放在对应框架入口，不放共享业务文件。原厂专属 native 放入对应目标的追加列表，并另行指定经验证的 `nativeTarget`。
- 身份优先级：显式 `--appid` > 目标 `appid` > package 默认值。保留有效的 package 默认值，目标值使用 10–20 位数字字符串。`--all --appid` 会统一覆盖所有目标，分别发行时省略该开关。版本始终来自 package。身份变化可能改变设备数据目录；工具不迁移数据，也不重写业务或 native 内硬编码的身份。
- 目标 ID 忽略大小写后仍须全局唯一，即使只选一个目标。冲突在编译前停止，避免大小写不敏感文件系统中的包互相覆盖。其他单个目标的配置错误仍独立汇总。
- [社区样例核对](community-update.md)说明为什么同一架构仍可能需要不同设备输入；[站点多设备章节](https://docs.posc.net/practice/multi-device)与[打包章节](https://docs.posc.net/practice/build)分别用于核对工具链维度与版本来源。字段是 SDK 约定，不是固件 API。

## 隔离与发布

- 回执 `inputsSha256` 取自 `build.inputs` 实际暂存的文件相对路径及内容，计算在目标配置写入和 adapter 执行之前。同一次调用中若后续目标与首份暂存摘要不同，该目标失败，已成功的包保留；恢复输入后重新运行整批。它不含空目录、未列入输入的依赖或适配器运行结果，不替代最终包 `sha256`。
- 目标有附加输入时，回执另记 `extraInputsSha256`，同样按实际暂存文件路径和内容计算；它允许随目标不同。两份输入摘要都在目标覆盖前计算，不包含编译器或最终清单。每个组合从同一份共享输入建立新的 staging，不原地修改源码或 package。
- `--all` 为每个目标分别运行，即使某个构建失败也继续后续组合，最终汇总非零退出。未知框架/非法目标配置先拒绝，不悄悄转成 Falcon。
- 每目标产物保持 `dist/device/<target>/<appid>.<version>.amr` 与 JSON 回执；不同框架必须使用不同 target ID，不覆盖彼此包。路径名中的版本沿用已有规则以 `_` 替换 `.`。
- 先核对输出 manifest、入口和 bytecode，再调用对应 verifier；成功后才发布 AMR/回执。失败保留上一次成功包，不拿历史包充本轮成功。
- OpenFalcon 的 BC5 模式要求 `of_app/app.js.bin` 存在，逐个检查业务 `.js.bin` 含标记 5 和后续数据，拒绝残留 `.js` 或 `.js.map`；源码模式拒绝空 JS 和混入的 `.js.bin`。两份根 BC1 提示入口单独校验。打包前按路径固定输出摘要，打包后逐项读取 ZIP，比对内容并拒绝遗漏、重复或额外文件；这不等同于在目标宿主完成反序列化、求值或页面启动。
- 原厂 cert 校验与 OpenFalcon 的包验证是两套规则，不要求 OpenFalcon 假造原厂 cert。OpenFalcon 首版拒绝 native feature 和 libs 输入；同 CPU 的原厂 `.so` 也不能冒充 BC5 QuickJS ABI 兼容。
- 构建目录、最终产物及中间文件必须被消费项目 Git 忽略，不能把生成包、编译后的 plugin、工具链或设备资料提交到 SDK 源码仓库。

## 验收口径

分别报告：公共业务测试、目标矩阵编排 fixture、实际 Falcon 编译器出包、实际 OpenFalcon Vite/源码或 BC5 出包、包内检查、设备安装/启动、可见画面、输入/退出。fixture 成功只能证明编排与错误路径；原厂提示 stub 成功不能证明 OpenFalcon 业务页面已执行。单台目标的验证不能替其他机型或其他框架补证。

完整示例和本轮实际运行证据在 handoff 收口；没有明确证据的目标组合保留待验，不写成全型号兼容。
