# ls-jl 社区来源调查

调查日期：2026-12-20（Asia/Shanghai）。任务引用：`tree-65c768d856a30017 / inventory`。本页为公开来源索引和实现建议，不代表已将列出的功能移植到 SDK，也不代表完成实机验收。

## 覆盖与取证方法

- 主体：[GitHub 用户 API](https://api.github.com/users/ls-jl) 返回 `type: User`、`public_repos: 29`。`ls-jl` 是个人账号，不是组织。
- 仓库分页：[page=1，per_page=100，type=owner，sort=full_name](https://api.github.com/users/ls-jl/repos?type=owner&sort=full_name&per_page=100&page=1) 返回 **29 项**，包含 fork，无 `Link: rel=next`；数量与主体公开仓库计数一致。因此第一页已到末页，没有把默认 30 项页面当成完整列表。此次没有必要的第二页，未声称请求过空第二页。
- 组织公开成员分页：**不适用**。没有组织 `/public_members` 集合；不能把个人的 followers、following、组织归属或提交作者当成公开组织成员。成员数及成员仓库覆盖数记为 N/A，不是“已证明没有协作者”。没有递归扩展至其他组织成员。
- 每个仓库均用 `git ls-remote --heads` 固定其元数据所列默认分支，得到下表的 **29 个完整提交 SHA**。后续 raw 文件全部使用提交 SHA，不以浮动 `main` 为证据。目录树请求得到的 SHA 与相应固定提交相符。
- 完整且 `truncated=false` 的 REST 树共 **6 个**：Cloudpan、2048forYDP、haasui-docs、PenChat、moonlight_embedded_for_dictpens、Pb。随后匿名 REST 配额耗尽，另 **4 个**仓库通过固定提交 GitHub HTML 目录索引补核：WPE4YDPv2、WPE4YDPv2-webkit、wangye-browse-qi、YDPx7_WiFi_P2P。HTML 仅代表访问到的目录，不冒充递归完整树。
- 已读取相关 README、下文明确列出的文本源码和可找到的许可正文；未读取每个仓库的所有源码。14 个未入选项按元数据/所取 README 保守筛除，无关联证据不等于证明仓库内绝无相关内容。
- 本次缓存仅在 Git 已忽略的 `build/community-fusion/lsjl/`；未克隆大型仓库，未下载 release、固件、驱动、AMR、归档或其他二进制内容，未访问设备或账户数据。目录元数据中出现二进制路径不表示下载了文件。

## 完整仓库清单

“相关”共 **15 项**：11 项应用/文档/工具，4 项平台边界资料。“API 许可”仅表示 GitHub 自动识别结果；具体采用以许可正文和逐文件声明为准。`未识别`、`NOASSERTION` 都不是授权结论。

| 仓库 / 固定修订 | 默认分支；fork | 筛选结论与理由 | API 许可 / 正文核对 |
|---|---|---|---|
| [2048forYDP · 5705ad82d680](https://github.com/ls-jl/2048forYDP/tree/5705ad82d680dc602f4287e917b4a7c1befa888b) | main；否 | 相关：Falcon 游戏、布局、存储和页面生命周期样例 | NOASSERTION；正文为 MIT，含原 2048 归属 |
| [AliOS-Things · a99f20706f9c](https://github.com/ls-jl/AliOS-Things/tree/a99f20706f9c666903a12a205edce13263b1fadb) | master；是 | 未入选：通用 IoT OS；已读 README，未建立此 fork 与当前词典笔 SDK 接口的特定关系 | Apache-2.0（API） |
| [BeamMP-P2P · f8ff95844e71](https://github.com/ls-jl/BeamMP-P2P/tree/f8ff95844e71e2dc3b0521e421b1edea214a1da5) | main；否 | 暂不采用：描述为空，README.md 未取得，没有词典笔关联证据；不按名字猜实现 | AGPL-3.0（API） |
| [bes2600-txfix · 4bd4dd112fdd](https://github.com/ls-jl/bes2600-txfix/tree/4bd4dd112fddb8c3a0d3b31495cc306935c86541) | main；否 | 平台相关：README 明指 RK3562 词典笔/BES2600；系统驱动不进入零侵入 SDK | GPL-2.0；README 明确 GPL-2.0-only，已读 COPYING |
| [casio-classwiz-emulator-download-links · 39177f6658e8](https://github.com/ls-jl/casio-classwiz-emulator-download-links/tree/39177f6658e843ed64ab3e44a05fa9f18ae95dc1) | main；否 | 未入选：README 为 Casio 模拟器下载链接，没有词典笔 API 关联证据 | 未识别 |
| [CasioEmuLite · 52938b78451f](https://github.com/ls-jl/CasioEmuLite/tree/52938b78451ff5f2409e95b00268f4d9d973dcdf) | stable；是 | 未入选：nX-U8 Casio 计算器模拟器，未确认词典笔适配 | GPL-3.0（API） |
| [chromium · f087a6341fe3](https://github.com/ls-jl/chromium/tree/f087a6341fe3e788f04baf0145dcbc21c94b606f) | main；是 | 未入选：Chromium 镜像；没有核实此 fork 的具体提交被 Pb 使用，不从同一所有者推导依赖 | BSD-3-Clause（API）；不是全 Chromium 逐组件许可结论 |
| [clawbot-weixin-standalone · 6e58a2bcb505](https://github.com/ls-jl/clawbot-weixin-standalone/tree/6e58a2bcb505df2cad8ba396b8b58b18bbcb5777) | main；是 | 未入选：所取 README 为微信/agent 服务，未见词典笔绑定 | NOASSERTION |
| [Cloudpan · 29afcd6353f0](https://github.com/ls-jl/Cloudpan/tree/29afcd6353f0350a8cbec53e3954884a6c6149da) | main；否 | 相关：POSC 资源站前端；只作出处导航，不是原生 SDK | GPL-3.0；已读 LICENSE |
| [haasui-docs · 79e0aadc72bd](https://github.com/ls-jl/haasui-docs/tree/79e0aadc72bdaa99028c719394bfc9a9dc74ea08) | main；否 | 相关：HaaS UI/Falcon Markdown API 资料与索引 | 未发现根许可；仅事实核对/链接 |
| [LiveAi · 09e5047a69b4](https://github.com/ls-jl/LiveAi/tree/09e5047a69b4743a923b4deea1518e4b9304a131) | main；是 | 未入选：自主社交 agent 集群，未见词典笔接口证据 | 未识别 |
| [moonlight_embedded_for_dictpens · ecd503d3d5b0](https://github.com/ls-jl/moonlight_embedded_for_dictpens/tree/ecd503d3d5b09dc520dd9e33b9da2f34a045c34a) | main；否 | 相关：RK3562/Falcon 串流应用及 native 桥；只提取生命周期/配置边界 | NOASSERTION；根声明项目适配为 GPLv3，保留上游声明 |
| [note-review · cc165527972a](https://github.com/ls-jl/note-review/tree/cc165527972a8ec67f9b18e8aaca7c01165c3429) | main；否 | 暂不采用：所取 README 只有标题，描述为空；无词典笔关联证据 | MIT（API，已取 LICENSE） |
| [note-review-skill · b7ba31dbd1ab](https://github.com/ls-jl/note-review-skill/tree/b7ba31dbd1abdd2f34db7e711c9923faf66a62ec) | main；否 | 未入选：笔记 review skill；未建立词典笔运行时关系 | MIT（API） |
| [note-skill · 4e4c86c7f619](https://github.com/ls-jl/note-skill/tree/4e4c86c7f6194c4d9123c2a56d1ccbc2e9ff85ae) | main；是 | 未入选：学习笔记 HTML 生成 skill，不是设备 API | MIT（API） |
| [Pb · 0d19a0046137](https://github.com/ls-jl/Pb/tree/0d19a0046137bdce481395981b450c2b3ca9f6d5) | main；否 | 相关：ARM64/HaaSUI 词典笔浏览器；显示、权限与证据边界 | NOASSERTION；原创部分 AGPL-3.0-only 或单独书面授权，第三方另计 |
| [Pen-LVGL · a8d9a668d63d](https://github.com/ls-jl/Pen-LVGL/tree/a8d9a668d63d69176e0c7a28740143381699a4c6) | master；是 | 相关：独立 LVGL 应用平台；非现有 JS SDK 的直接适配 | LGPL-2.1（API，已读根 LICENSE）；未完成新增平台逐文件授权审计 |
| [PenChat · 2c67db0557d8](https://github.com/ls-jl/PenChat/tree/2c67db0557d8f888cf54862bbcad438ff2bc2162) | main；否 | 相关：词典笔原生 LVGL AI 应用；网络/生命周期/存储的工程证据 | Apache-2.0 自有部分；第三方和授权未明材料见下文 |
| [rk3562-dictpen-kernel · f22a33c54721](https://github.com/ls-jl/rk3562-dictpen-kernel/tree/f22a33c547212b2561761e49de1eea77350f6129) | dictpen/rk3562-5.10.160；是 | 平台相关：内核/板级参考；不移植到零侵入 SDK | NOASSERTION；README 声明保留 COPYING/逐文件许可，不作统一授权推断 |
| [ToyTransformer · 23c2785c9161](https://github.com/ls-jl/ToyTransformer/tree/23c2785c9161729a0a8dea241ef11a56788bb622) | main；是 | 未入选：Transformer 学习项目，无词典笔适配证据 | MIT（API） |
| [twoyi · dd052a07a812](https://github.com/ls-jl/twoyi/tree/dd052a07a812e742ec7583da393466ccc066a8b1) | main；是 | 未入选：Android-on-Android 容器；不能据此推定适用于定制 Linux Falcon | MPL-2.0（API） |
| [wangye-browse-qi · ea250f27b51c](https://github.com/ls-jl/wangye-browse-qi/tree/ea250f27b51cb07fd919c43ca005c96765297abd) | main；否 | 相关：源码确认 Falcon/native browser/canvas 外壳；README.md 404 | 未识别且未找到根许可，不复制源码 |
| [WebAI-toolcalling-daemon · 5b40ae30a86a](https://github.com/ls-jl/WebAI-toolcalling-daemon/tree/5b40ae30a86a3b60dcc7a7fd75a227b7fa8adee7) | main；否 | 未入选：AI/tool-calling daemon；所读资料未建立词典笔宿主关系 | MIT（API） |
| [wgpro · 21f72799f749](https://github.com/ls-jl/wgpro/tree/21f72799f749d2547b992da7e27ac1b12170e206) | main；是 | 未入选：Android 穿戴管理工具，非词典笔 JS API | 未识别 |
| [WPE4YDPv2 · 051d8baac9b3](https://github.com/ls-jl/WPE4YDPv2/tree/051d8baac9b3c7aa850a06d1650a927c943ad978) | main；否 | 相关：Direct WPE 的 Falcon 外壳，显式生命周期/显示/键盘策略 | NOASSERTION；原创外壳 MIT，WebKit 派生材料另计 |
| [WPE4YDPv2-webkit · ebf5be6b695c](https://github.com/ls-jl/WPE4YDPv2-webkit/tree/ebf5be6b695c41247cfe6ef850baae30df0222f6) | main；否 | 平台相关：定制 WPE 引擎；ReadMe.md 确认，不是 JS 通用库 | 未识别；未找到统一根许可，未做逐文件审计 |
| [y02-definitely-stock · caa03f903a91](https://github.com/ls-jl/y02-definitely-stock/tree/caa03f903a917d33a9ff03215d0a0968dd4d67c3) | main；否 | 平台相关：Y02 Android 13 Go 源码/板级适配，不是当前原厂 Falcon 契约 | 未识别；只读 README，不据 Android 来源概括全仓许可 |
| [YDPx7_WiFi_P2P · aa2b73b33479](https://github.com/ls-jl/YDPx7_WiFi_P2P/tree/aa2b73b334796beeeb36df9026be05d661b3baea) | main；否 | 相关：Falcon PenMesh UI 与定制 native 服务；PENMESH.md 证明有系统前置条件 | 未识别且未找到根许可，不复制源码 |
| [YoudaoPenToolbox · e08bab52ca8a](https://github.com/ls-jl/YoudaoPenToolbox/tree/e08bab52ca8ac7c31e2606aa6d001cdf5798aee3) | main；是 | 相关：Windows 设备管理工具；不作为设备侧 JS 库引入 | AGPL-3.0；README/根许可已读 |

## 相关来源的采用点与边界

### 1. Cloudpan：资源索引与原生实现必须分开

[README](https://github.com/ls-jl/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/README.md) 只有资源站说明；完整树为 11 项。[repo](https://github.com/ls-jl/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/repo#L1) 列出 `penosext/Cloudpan` 和另一资源仓库，[app.js](https://github.com/ls-jl/Cloudpan/blob/29afcd6353f0350a8cbec53e3954884a6c6149da/js/app.js#L129) 从上游清单聚合 releases。采用点仅为追溯导航；未访问或下载这些 release 资产。本仓库不提供可直接移植的 X7 Pro native HTTP/IME 契约，也不能把它的 GPL-3.0 自动赋给资源清单内其他项目。

### 2. haasui-docs：文档契约要区分模块族

[README](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/README.md#L1) 自述是移除外链、图片和下载引用后的 Markdown 资料包，105 页、139 个 JSAPI 索引项；数量是上游自述，不是本次逐页阅读数量。已读函数索引、目录索引、全局信息、app global、Bashi HTTP、storage-kv。

- [Bashi HTTP](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/docs/jsapi/bashi/http.md#L17)：`headers` 为字符串数组，`timeout` 单位秒；示例把 Promise 结果直接当二进制读取。它没有证明 `{status, body}` 或 `{statusCode, data}` 响应，也未证明禁止重定向/逐请求取消能力。不能把它塞入当前 `createFalconTransport` 后声称支持。
- 同页示例的逐字节 `String.fromCharCode` 不能作为通用 UTF-8 文本解码实现；采用其参数事实，不复制示例逻辑。
- [storage-kv](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/docs/jsapi/system/file_crypto/storage-kv.md#L17) 明确位置式异步 `getStorage(key)`、`setStorage(key,value)`，后者 0 表示成功；[global](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/docs/jsapi/env/global.md#L5) 列出 `deviceWidth/deviceHeight` 及应用路径，不能由尺寸推导 CPU/ABI。
- 根目录未发现许可；仅独立总结事实和固定出处链接，不搬运文档正文或示例。

### 3. 2048forYDP：页面资源和状态保存样例

[MIT 正文](https://github.com/ls-jl/2048forYDP/blob/5705ad82d680dc602f4287e917b4a7c1befa888b/LICENSE#L1) 保留 ls-jl 与 Gabriele Cirulli 归属，纠正 API 的 `NOASSERTION`。已读 README、base-page 和游戏页面：

- [base-page](https://github.com/ls-jl/2048forYDP/blob/5705ad82d680dc602f4287e917b4a7c1befa888b/src/base-page.js#L18) 持有事件、timeout、interval，在卸载 finally 中 release。这一能力当前 SDK 已有，不建议重复建另一套页面基类。
- 同文件依赖全局 `eventMap`，且 `sleep` 等待的 timer 被释放时不会主动结算 Promise；本 SDK 已有 scoped token 与 `ECLOSED` 语义，不能回退为样例行为。
- [saveGameState](https://github.com/ls-jl/2048forYDP/blob/5705ad82d680dc602f4287e917b4a7c1befa888b/src/pages/index/index.vue#L1418) 连续保存最高分、设置、局面，说明小型应用也有多项状态提交需求。它不是已有批处理实现，也没有低 I/O 性能测试，后文批处理是独立设计建议。

### 4. WPE4YDPv2：原创 MIT 外壳可作模式参考

已读 [LICENSE](https://github.com/ls-jl/WPE4YDPv2/blob/051d8baac9b3c7aa850a06d1650a927c943ad978/LICENSE#L25)、THIRD_PARTY_LICENSES、README 和三个 utils 源文件。根 MIT 只覆盖原创外壳/桥/脚本；`wpe-drm` 的 WebKit 派生部分仍为逐文件 BSD/LGPL 等，不作整体 MIT 推断。

- [browser-lifecycle](https://github.com/ls-jl/WPE4YDPv2/blob/051d8baac9b3c7aa850a06d1650a927c943ad978/src/utils/browser-lifecycle.js#L88) 用 startToken/可见性挡住迟到启动，stop 时清 timers、停止键盘轮询并关闭自有播放器。采用“操作代次失效后不再启动副作用”的模式，不引入浏览器进程管理。
- [display-resolver](https://github.com/ls-jl/WPE4YDPv2/blob/051d8baac9b3c7aa850a06d1650a927c943ad978/src/utils/display-resolver.js#L69) 将面板、DRM transport、旋转、布局模板分开；文件后部含型号推断和硬回退，不能全部搬进通用库。尤其文件顶部固定面板/旋转值不是所有 X7 Pro 的默认参数。
- [keyboard-bridge](https://github.com/ls-jl/WPE4YDPv2/blob/051d8baac9b3c7aa850a06d1650a927c943ad978/src/utils/keyboard-bridge.js#L186) 以请求 id 匹配完成并区分 confirmed/cancelled/expired/superseded/failed。桥还含 native 文件协议和高频轮询，不作为 SDK 默认传输。当前 SDK 的系统 IME 清理和取消已存在，不重复移植。
- WPE runtime 的显示接管、外部进程和系统环境要求不属于零侵入 JS SDK；本次未取 runtime 二进制。

### 5. PenChat：流式网络与第三方许可边界

已读 [README](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/README.md)、根 LICENSE/NOTICE、THIRD_PARTY_NOTICES、HTTP-CONNECTIONS、http_service.cpp、stream_progress.hpp。

- [http_service.cpp](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/native/lvgl-app/src/http_service.cpp#L17) 明确 active/queue/pool/socket 上限；[receive](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/native/lvgl-app/src/http_service.cpp#L103) 检查取消和累计响应字节，将流式数据交给 chunk callback。它是 native CURL 网络线程，不是 Falcon JS HTTP 已有能力。
- [HTTP-CONNECTIONS](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/docs/HTTP-CONNECTIONS.md#L10) 区分协议完成与 HTTP 收尾、拒绝自动重复提交、隔离凭据代次的连接池。性能数字属于该项目所述环境，本调查没有复跑。
- [stream_progress](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/native/lvgl-app/src/stream_progress.hpp#L4) 区分实际输出与心跳；具体 15 秒/120 秒是业务策略，不设为 SDK 跨应用默认值。
- [第三方声明](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/THIRD_PARTY_NOTICES.md#L53) 明确部分 Falcon/JQ SDK、扫描模型和校准材料授权未确认/未取得；Apache-2.0 只覆盖自有部分。没有下载这些资源或复制授权未明 SDK 代码。设备表和验收叙述仅作为来源声明，不升级为本 SDK 的兼容承诺。

### 6. Pb 与 Moonlight：显示/生命周期证据不等于通用能力

- Pb 已读 README、根 LICENSE、BrowserDisplayConfig.h/.cpp、BrowserSessionPolicy.h。[显示接口](https://github.com/ls-jl/Pb/blob/0d19a0046137bdce481395981b450c2b3ca9f6d5/jsapi/src/jsapi_browser/BrowserDisplayConfig.h#L22) 分开 DRM 输出、旋转和显示电源；不可用或歧义状态不被伪装成有效值。可采用“未知值保留未知、profile 显式注入”的约束，不复制 native 探测或默认读取系统目录。原创许可是 [AGPL-3.0-only / 单独书面授权二选一](https://github.com/ls-jl/Pb/blob/0d19a0046137bdce481395981b450c2b3ca9f6d5/LICENSE#L6)，书面授权不是自动授予；第三方权利另计。
- Moonlight 已读双语 README、根 LICENSE、frame.vue、JSRgbFramePlayer.h。[frame.vue](https://github.com/ls-jl/moonlight_embedded_for_dictpens/blob/ecd503d3d5b09dc520dd9e33b9da2f34a045c34a/src/pages/frame/frame.vue#L164) 有启动代次、watchdog 和离开状态；[说明](https://github.com/ls-jl/moonlight_embedded_for_dictpens/blob/ecd503d3d5b09dc520dd9e33b9da2f34a045c34a/README.zh-CN.md#L13) 明确子进程和独立显示链路。可复用的是资源所有权/取消思路；其 RK3562 native、显示接管、设备控制和固定尺寸不进入通用库。根声明适配为 GPLv3，不能改贴 SDK 许可。

### 7. 其余相关项的处置

| 来源 | 已核对证据 | 采用点 / 不采用边界 |
|---|---|---|
| [Pen-LVGL README](https://github.com/ls-jl/Pen-LVGL/blob/a8d9a668d63d69176e0c7a28740143381699a4c6/README.md#L3) | README、根 LICENSE | 独立平台/应用 SDK，README 自报预生产且 Y01 尚未通过相应设备认证；不是现有库可选一个 feature 就具备的运行时。只索引，不移植平台，不审计其密码机制。 |
| [wangye-browse-qi 页面](https://github.com/ls-jl/wangye-browse-qi/blob/ea250f27b51cb07fd919c43ca005c96765297abd/src/pages/index/index.vue#L33) | HTML 根/src 目录、package.json、app.json、index.vue 的入口/尺寸逻辑 | native `browser` 与 canvas UI，package 固定 QuickJS 20200705/bigNum=false；不能由此证明目标 ABI 或二进制可用。无根许可，不复制；页面的固定尺寸回退不推广。 |
| [YDPx7_WiFi_P2P](https://github.com/ls-jl/YDPx7_WiFi_P2P/tree/aa2b73b334796beeeb36df9026be05d661b3baea) | HTML 根/src、package.json、app.json、PENMESH.md | 定制网络服务且有系统前置条件，非普通 Wi-Fi JS 端口；不纳入 SDK 网络默认后端，不引入部署/系统修改流程。根 README.md 404，无许可确认。 |
| [WPE4YDPv2-webkit ReadMe](https://github.com/ls-jl/WPE4YDPv2-webkit/blob/ebf5be6b695c41247cfe6ef850baae30df0222f6/ReadMe.md#L1) | 固定根目录及正确大小写 ReadMe.md | 专用 WPE 引擎分支；只记录依赖关联，未逐补丁审计，未推定统一许可，不引入引擎源码。 |
| [bes2600-txfix README](https://github.com/ls-jl/bes2600-txfix/blob/4bd4dd112fddb8c3a0d3b31495cc306935c86541/README.md#L5) | README、COPYING | 平台相关性已明确，排除全部驱动实现和操作流程；不会以该驱动存在推定原厂设备具备某网络能力。 |
| [rk3562-dictpen-kernel README](https://github.com/ls-jl/rk3562-dictpen-kernel/blob/f22a33c547212b2561761e49de1eea77350f6129/README.md#L41) | README、已取得的根许可文本 | 该修订自报完成编译但新内核实机启动等未完成；只记录板级来源，不移植系统代码，不借历史硬件验收证明该分支。 |
| [y02-definitely-stock README](https://github.com/ls-jl/y02-definitely-stock/blob/caa03f903a917d33a9ff03215d0a0968dd4d67c3/README.md#L5) | README | Android 移植工程与原厂定制 Linux Falcon 必须分开；不下载其提及的外部资产，不将“源码公开”写成“可完整复现”。 |
| [YoudaoPenToolbox README](https://github.com/ls-jl/YoudaoPenToolbox/blob/e08bab52ca8ac7c31e2606aa6d001cdf5798aee3/README.md#L17) | README、LICENSE | Windows/.NET PC 管理程序。仅识别设备工具来源，不把其安装/备份/系统管理业务塞进设备侧库；未审计或采用其设备访问机制。 |

## 面向现有 SDK 的具体实现建议与落实

以下是独立设计提案，方法名及签名不是上游已有 API。来源调查完成后，主任务另行分配 `utf8` 实现：已完成下述严格增量 decoder 的独立模块和定向测试，公共入口由主任务集成；其余仍是未实现建议。顺序按通用性与可离线验证性排列。

### P1：公共且有界的 UTF-8 字节解码

调查基线的 [network.ts](../features/http/universal/network.ts) 返回字节，私有卷的 [data.ts](../features/storage/universal/data.ts) 和更新器 [update.ts](../features/http/universal/update.ts) 各自处理 UTF-8，原先没有公共增量 decoder。Bashi 文档示例及 PenChat chunk 路径说明字节和文本边界需要明确。

落实接口：[utf8.ts](../features/http/universal/utf8.ts) 的 `createUtf8Decoder(options?: {maxBytes?: number}): {push(chunk: ArrayBuffer | ArrayBufferView): string; finish(): string; close(): void}`。只提供严格模式，累计预算默认 1 MiB，可配置为正安全整数；没有另增一次性接口。

实现不依赖 DOM TextDecoder/Node Buffer，只处理视图的 byteOffset/byteLength；跨 chunk 以标量和剩余长度保存最多 3 字节前缀信息，不保留已输出正文。保留 BOM 和 ASCII NUL。非法编码/不完整 EOF 抛 EINTEGRITY，超预算抛 ENOSPC，参数错误抛 EINVAL；finish、close 或 push 出错后终态 ECLOSED。仅为同步小状态机，不宣称宿主支持流式 HTTP。

[定向测试](../test/utf8.test.mjs) 真实 RED 为缺少 factory 的 0/12，独立编译后 GREEN 为 12/12；覆盖混合中文/四字节字符的 512 种分片、边界 Unicode、空输入、非零 offset/DataView、非法续字节/过长编码/代理区/越界码点、截断、预算和终态。编译仅写入忽略目录 `build/community-fusion/lsjl/utf8-test/`，未运行全套测试。

证据：[Bashi 参数/字节结果示例](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/docs/jsapi/bashi/http.md#L21)、[PenChat chunk 回调](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/native/lvgl-app/src/http_service.cpp#L103)。

### P1/P2：私有逻辑卷一次提交多项修改

当前 [data.ts](../features/storage/universal/data.ts) 的 `access` 每个变更都枚举 key、读整卷、解析、打包，再决定是否 setStorage；`core.kv.stage/flush` 已有暂存但逐 key flush，不等于同一私有卷多操作一次提交。2048 的一轮保存包含多个独立状态项，是可复现的需求证据。

建议 `data.batch(edits: readonly DataEdit[]): Promise<void>`，首版只支持显式 `mkdir`、`writeFile`、`rm` 三种有限指令，最多固定项数。全部路径/配额先在同一内存快照验证，再在现有宿主锁内最多调用一次 setStorage；中途失败不写入。不要接受异步回调式 transaction，避免 await 长期占锁；无变更不写盘。它只能保证库内的单次宿主写入，不承诺宿主崩溃原子性。离线测试用计数宿主验证一次提交、失败零写、并发串行与完整配额检查。

证据：[2048 保存序列](https://github.com/ls-jl/2048forYDP/blob/5705ad82d680dc602f4287e917b4a7c1befa888b/src/pages/index/index.vue#L1418)、[storage-kv 返回语义](https://github.com/ls-jl/haasui-docs/blob/79e0aadc72bdaa99028c719394bfc9a9dc74ea08/docs/jsapi/system/file_crypto/storage-kv.md#L35)。这是减少现有 SDK I/O 次数的设计，不声称上游已有该批处理功能。

### P2：显式端口的流式请求，而非把完整响应切块伪装 streaming

现 [createNetwork](../features/http/universal/network.ts) 有 request、download、upload、socket，没有 requestStream，且现有 HTTP 请求取消主要绑定 network 根生命周期。

建议 `network.requestStream(options: {url: string; method?: 'GET' | 'POST'; body?: Uint8Array; purpose?: string; timeoutMs?: number; maxBytes: number; onChunk: (chunk: Uint8Array) => void}): {result: Promise<{status: number; headers: Record<string,string>}>; cancel(): void}`。只在显式 `transport.requestStream` 存在并满足重定向/取消/字节契约时 `supports('requestStream')` 才为真；保留现有来源限制和上传授权；POST 不自动重试；cancel 幂等、迟到 chunk 不再交付。协议/SSE parser 可作为另一层纯数据工具，不混入模型厂商业务。首版无真实 streaming port 时返回 ENOTSUP，不能先缓冲全部响应再模拟进度。

证据：[PenChat 上限与接收实现](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/native/lvgl-app/src/http_service.cpp#L17)、[协议/HTTP 完成分离](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/docs/HTTP-CONNECTIONS.md#L22)。native CURL 后端本身不在本轮移植建议内。

### P2：显示证据元数据，不自动纠正机型

现 [createViewport](../features/core/universal/core.ts) 已处理设计/屏幕/原始坐标矩阵；可补充纯数据 `validateDisplayProfile(input): DisplayProfile`，字段分别表示逻辑视口、物理面板、transport 尺寸、显示旋转、触摸变换与来源。只验证合法整数、有限矩阵与显式旋转；缺失字段保留 null，不由设备名、主题字符串、宽高比例猜测。不要复制上游型号回退表或在库导入时探测系统路径。无明确消费需求时，先保留为文档 schema 即可，不必新增 runtime 抽象。

证据：[WPE 旋转/布局分层](https://github.com/ls-jl/WPE4YDPv2/blob/051d8baac9b3c7aa850a06d1650a927c943ad978/src/utils/display-resolver.js#L69)、[Pb 不可用/歧义返回约定](https://github.com/ls-jl/Pb/blob/0d19a0046137bdce481395981b450c2b3ca9f6d5/jsapi/src/jsapi_browser/BrowserDisplayConfig.h#L25)。

## 限制与复核结果

- 仓库枚举是调查时快照；公开仓库后续新增/转私有不由此页覆盖。固定修订可防止后续默认分支变动影响源码出处，但 API 仓库列表本身是可变端点。
- 匿名 REST 403 限制影响后续完整树获取，不影响已经得到的 29 项仓库枚举。HTML 补核只覆盖已访问目录；Pen-LVGL、平台/PC 工具只做 README/许可层边界审阅，不能称全仓源码审计。
- 原始抓取存在少数网络超时，关键 WPE utils 已通过同一 SHA 的 raw 请求重取成功。两个无 README 项已用 package/页面或 PENMESH 文档补证；WPE 引擎的正确文件名是 `ReadMe.md`。
- 未确认许可的项目仅作事实索引；本页没有粘贴上游实现。API 自动识别与正文冲突已显式保留。没有给其他来源统一换许可证。
- 未运行上游程序、上游测试、设备安装或实机操作；上游 README 的构建/性能/设备通过叙述都只是来源自述。来源调查新增本页；追加 `utf8` 任务另新增独立模块和测试，入口导出及整合验收由主任务负责。
- 已核对缓存忽略规则；未提交、未推送，未改动既有未提交工作。回滚只涉及本次三个新增文件及主任务明确记录的入口增量；忽略缓存不是项目交付内容。
