# S7P SDK 适配交接

日期：2026-12-04。

## 当前结论

**本地构建已完成；真机已安装并执行启动命令，但尚未确认应用模块执行、原生函数返回或有效页面图像，验收未通过。**

SSH 初次中断后曾完成本地部分；用户随后要求继续实机验证。本轮重新确认 appid 未占用、运行库校验值未变和加载器符号存在后，已安装独立测试应用并执行启动命令。两条命令均返回 `ret: 0`。最初预览看似黑屏，但像素复核确认 `capture` 返回 RGBA 四通道均为零的全透明空帧，不能证明设备实际黑屏；宿主日志中也未观察到烟测结果，原因尚未确定，不能推断 JS 一定没有执行或把命令返回成功当作验证通过。

进一步的独立运行库探针确认：设备接受字节码版本 `1`、拒绝版本 `2`，且能够反序列化已安装的 `app.js.bin`。现有 `bigNum: false` 未修改。之后 SSH 再次无法完成 banner 握手；多次有时限重试及原生 OpenSSH 均失败，即使用户确认原地址恢复后仍未连接成功。因此文本脚本对照包尚未上传，测试应用和临时文件尚未退出/清理。**当前阻塞是可用设备连接，不是等待安装授权。**

最后一轮有界恢复共六次尝试，均在收到 SSH banner 前失败；未进入认证，未执行设备命令，没有新的设备写入，也未取回 framebuffer。该轮后台重试已结束，本会话未完成测试应用退出或残留清理。下述设备内容按断线前最后已知状态记录；若设备之后重启或有人操作，必须重新核对，不能假设前台应用或 `/tmp` 文件仍保持不变。

目前没有证据需要新增 S7P 专属实现或编译目标，因此复用现有 `cvi` 做候选验证，不把设备营销名称变成兼容性判断条件。

## 已取得的实机证据

以下仅适用于本次连接的设备，不代表所有 S7P。

| 项目 | 实测结果 | 边界 |
| --- | --- | --- |
| SKU | `OVERHEAD_Y08_SKU_CHN_PLUS` | 来自 `yd_misc_info_tool -r YD_LINUX_SKU_ID -t string` |
| 系统 | Buildroot 2021.05-rc3，Linux 5.10.4，`armv7l` | 不是 Android；内核架构不单独作为用户态 ABI 证据 |
| 小程序宿主 | `/usr/bin/miniapp`，ELF32、小端、ARM EABI5 | 解释器 `/lib/ld-linux-armhf.so.3` |
| libc | glibc 2.33 | 动态加载器和 libc 文件名均含 `2.33` |
| QuickJS 运行库 | `/usr/lib/libquickjs.so`，含 `2020-07-05` 版本标识 | 下载后的 ELF 确认 hard-float；版本字符串不能证明扩展 ABI 完全一致 |
| C++ 运行库 | `libstdc++.so.6.0.28` | 本次最小模块不依赖它 |
| 帧缓冲 | `cvifb`，virtual size `240,2040`，32 bpp，stride 960 | 不能直接视为页面逻辑尺寸 |
| 应用根目录 | `/userdata/miniapp`、`/userdisk/miniapp`、`/userdisk/secondary/miniapp` | 只检查目录和候选 appid，不读取其它应用业务数据 |
| 测试 appid | `8000000000000997` | 本轮重新查目录及系统包清单未占用后安装；现属于本轮新建测试应用，不应再称为“未安装” |
| 加载器符号 | `registerCModuleLoader` | 已在固件 `libfalcon.so` 和 `libjsapi_proxy.so` 中确认 |
| 新路径截图 | PNG 输出 `1020×240`；`captureFB` 输出 `240×2040` | 首张 PNG 为四通道全零的透明空帧，不是有效画面证据；不等于已确认 Falcon 逻辑宽高 |
| QuickJS 字节码 | 版本 `1` 接受，版本 `2` 报 `invalid version (2 expected=1)` | 使用设备实际运行库的独立进程探针；本次 `.bin` 成功反序列化为模块，但尚未证明执行成功 |

固件版本、Falcon 运行时环境对象、逻辑宽高、存储参数协议和各业务能力仍未完成核实。资源目录 `env.json` 为空对象，不代表运行时 `$falcon.env` 必为空；BigInt 导出和 `bf_*` 符号也不能替代实际字节码读取测试。

经验笔记中的 S7 Pro `1020×240`、CV1826/ARMv7 仅作为线索。没有将该分辨率、X7 Pro 的触摸矩阵、电量路径或启动行为写成 S7P 默认值。设备时钟也没有套用其它设备“慢 15 分钟”的经验，应在恢复连接后重新测量。

## 本次源码变更

- `examples/device-test/src/app.js`：通过公共 `createPenSDK` 读取注入的元数据，不再固定调用 `setViewPort(640)`。
- `examples/device-test/src/smoke.js`：仅在宽度已知时配置视口；原生 hello 调用一次，验证返回值，并保留调用失败时的设备元数据。
- `examples/device-test/src/app.json`：增加 core 的源码构建输出别名。
- `examples/device-test/src/pages/index/index.vue`：保留原有 `100vw/100vh` 改动，按左右区域显示结果和元数据，字号使用 `vh`，仅输出一条结构化报告。
- `examples/device-test/package.json`：明确示例源文件为 ESM。
- `examples/device-test/tsconfig.json`：隔离 SDK 根 TypeScript 配置，避免 Falcon 打包器的 `outDir` 冲突；生成内容留在忽略的 `.falcon_`。
- `test/device-test.test.mjs`：新增六项行为测试。
- `README.md`：记录候选支持边界、烟测入口及实际构建命令含义。

本次没有修改通用能力实现、原生模块源码或构建目标。原有 X3s 目标、PM 无 BigInt 掩码实现及对应测试均保留。工作前快照位于忽略的 `build/s7p/baseline.patch`，不要用整体恢复命令覆盖这些已有改动。

## 本地验证结果

| 验证 | 结果 |
| --- | --- |
| `corepack pnpm typecheck` | 通过，退出码 0 |
| 新增六项烟测契约测试 | 6/6 通过 |
| 全量 `corepack pnpm test` | **未全绿**：113 项，111 通过、1 失败、1 跳过 |
| 唯一失败 | 基线已有 `test/cli.test.js` 的 `CLI entry point runs directly as an executable`；Windows 直接启动 `.js` 返回 `EFTYPE`，退出状态为 `null`，断言期望 0 |
| 跳过 | 基线已有 TypeScript 7 API 与文件系统类型测试夹具不兼容 |
| `cvi` 原生 `helloworld` | 构建成功，make 退出码 0 |
| QuickJS 2020-07-05 编译 | 成功，示例配置 `bigNum: false` |
| 完整 AMR 打包 | 成功，已检查包内清单、字节码及原生库字节 |
| 真机安装及启动命令 | 已执行，均返回 `ret: 0` |
| 真机原生库映射 | 已在宿主 `/proc` 映射中确认；不等于已验证原生函数调用 |
| 真机函数结果及显示 | **未确认**：`capture` 是全零透明帧，没有观察到 `[dictpen-lib-test]` 报告，未得到 `helloworld target: cvi` 的真实返回；不能据此认定实机黑屏 |
| 真机字节码读取 | 独立进程使用真实运行库成功反序列化测试模块；未执行模块，不证明应用框架启动成功 |

修改前基线为 107 项、105 通过、1 失败、1 跳过。新增测试没有引入新的回归失败；未修改或跳过既有失败以伪造全绿。

原生模块静态检查：ELF32、小端 ARMv7、EABI5 hard-float，导出 `custom_init_jsapis`；仅依赖 `libc.so.6`、`libdl.so.2`，本次所有版本化导入为 `GLIBC_2.4`。QuickJS 与 `registerCModuleLoader` 等符号仍需真实宿主解析。**静态检查和成功链接不证明运行时 ABI 兼容。**

构建仍有旧工具警告：QuickJS 头文件警告、Node 18 的 `http_parser` 弃用提示、既有 core 循环依赖、原生外部模块提示及测试应用未配置 icon。没有因此宣称真实渲染已验证。

## 本地复现

使用项目固定的 pnpm，并准备兼容设备的 QuickJS 2020-07-05 头文件、Zig 和 Make。不要把本机离线工具的个人绝对路径写进公共构建配置。

```sh
corepack pnpm typecheck
corepack pnpm exec tsc
node --test test/device-test.test.mjs
corepack pnpm test
```

设置 `QUICKJS_INCLUDE` 为已核对的头文件目录；其未设置时，下面命令会停止。首次克隆的默认 submodule 也必须先核对 ABI，不能仅凭目录存在就认为适用。

```sh
make TARGET=cvi helloworld QUICKJS_INCLUDE="${QUICKJS_INCLUDE:?set compatible QuickJS headers}"
```

本机使用 Zig 0.17.1 和匹配的 2020-07-05 头文件完成构建。MSYS Make 曾丢失传给子进程的缓存环境变量，首次尝试出现 `AppDataDirUnavailable`；把 `ZIG_LOCAL_CACHE_DIR`、`ZIG_GLOBAL_CACHE_DIR`、`TMPDIR`、`TMP`、`TEMP` 作为 make 命令行变量传入后成功。实际命令保留在忽略的 `build/s7p/cvi-helloworld-retry-command.txt`；缓存和临时目录均在 `build/s7p/`。

示例的 `aiot-cli` 需来自其依赖；本机只读复用了已有 Falcon CLI 1.0.32、Node 18.20.8，并将本地 Falcon UI 复制到被忽略的示例依赖目录，没有安装新包或改动相邻工程。其它开发机先按示例依赖准备工具，再从示例目录执行：

```sh
cd examples/device-test
node ../../dist/cli/index.js configure --features helloworld
node ../../dist/cli/index.js generate --target cvi
pnpm build
```

不要从 SDK 根目录用 Falcon `--dir` 代替切换目录：该版本的 TypeScript 插件按当前工作目录查找配置，可能重新触发根 `outDir` 冲突。

本地交付物（均已被 Git 忽略）：

- `dist/native/cvi/libjsapi_dictpenlib_helloworld.so`：98,200 字节。
- `examples/device-test/8000000000000997.0_1_0.amr`：48,016 字节。
- 包中仅有 `app.js.bin`、`manifest.json` 和对应的原生 `.so`；已逐字节核对包内库与本次构建库一致。
- `build/s7p/`：只读探测、基线/最终测试、原生构建和 ELF 检查记录。下载的设备库放在独立目录，没有执行；辅助脚本放在另一个工具目录。

## 真机运行记录与待续定位

- 实际执行 `miniapp_cli install` 和 `miniapp_cli start 8000000000000997 index`；安装路径为 `/userdisk/secondary/miniapp/data/mini_app/pkg/8000000000000997/a/`。
- 固件把库名改为 `libjsapi_dictpenlib_helloworld_662080142.so`；该库已出现在宿主映射中。该次宿主 PID 为 2874，首次启动后保持不变，但后续恢复连接仍须重新定位 PID。
- 通过全新路径采集了两张 `capture` 帧和一张 `captureFB` 帧；首张 `1020×240` PNG 已拉取，像素极值为 `((0,0),(0,0),(0,0),(0,0))`，即全透明空帧。最初“黑屏”的判断已纠正；应读取 `captureFB` 或实物画面才能判断渲染。另外两张尚未拉取比较，不能宣称完成帧字节对比。
- 宿主日志先复制为独立快照再拉取。快照含动态加载路径和页面创建记录，但没有烟测结果。加载日志的 ERROR 级别本身不证明 `dlopen` 失败，映射证据表明至少已完成装载。
- 隔离进程探针加载设备 `/usr/lib/libquickjs.so`；第一次因缺少厂商库搜索路径失败，改用已从宿主读取的库目录后成功。只为探针进程设置环境变量，没有修改系统配置或共享库。
- 独立设备 QuickJS 探针接受字节码版本 `1`、拒绝版本 `2`（expected=1），成功将已安装 `.bin` 反序列化为模块（tag=-3），但未执行应用模块；现有 `bigNum: false` 未修改。相同源码的文本脚本（非预编译字节码）对照包已在本地构建，但连接断开前尚未上传。规范交付路径的 AMR 已恢复为原始字节码包；对照包另存于忽略的 `build/s7p/live-20261204-1203/package-text/`。
- core 导入图的局部只读审查没有发现可证实的启动期宿主调用或不可用全局；循环依赖也没有被证明是原因。不要据此随意重构或修改通用能力。

本地证据位于忽略目录 `build/s7p/live-20261204-1203/`，截图在 `frame-start-1/screen.png`，稳定日志在 `log-start-1/host.log`。分析日志时只关注本次 appid 和标记，避免传播其它应用的无关内容。

设备端尚未清理的本轮内容：

- 本轮测试应用 `8000000000000997` 及安装器为其创建的记录/缓存。
- `/tmp/dictpen-lib-s7p-20261204-1203-verify/`：原始 `smoke-cvi.amr`、两张 capture PNG、一张 captureFB PNG、两份日志快照，以及 `bytecode-version`、`bytecode-module` 两个探针。文本对照包的上传在认证前失败，未执行其安装。

未读写其它应用业务数据，未申请权限，未发送 SDK 业务请求，未注入输入事件，未杀宿主或卸载应用。测试应用的系统登记是真实残留，不能描述为设备零写入。

## 恢复真机验收的步骤

恢复连接后的第一阶段只读：先核对身份并拉取本轮已有的 `captureFB`、其它截图和稳定日志，保全现场。读完证据后再决定是否需要安装文本对照包；不要把下列后续更新、退出或清理步骤混入只读恢复任务。

1. 使用用户提供的连接信息恢复 SSH，核对主机密钥，不关闭校验；仓库不保存地址凭据。
2. 再次核对 SKU、固件、宿主 ELF、QuickJS 构建和应用目录；若和本次不同，重新评估候选目标。
3. 读取真实 Falcon 元数据，确认宽高字段和逻辑视口语义。当前示例只消费已有 SDK 契约，不证明这些字段在 S7P 存在。
4. 核对 appid `8000000000000997` 的现有目录与清单，确认仍为本轮安装的测试应用；只有这个已确认归属的 appid 可以继续更新。若发现其它内容或不明改动，先通过工具询问，不覆盖、不卸载。
5. 使用本轮独立临时目录或新建同前缀目录暂存对照包，仅更新已核对归属的本轮测试 appid；不触碰其它应用或 storage。文本对照只改变是否预编译，不同时改动源码或 BigNum 配置，以便隔离问题。
6. 按实机工具验证启动语法，不插入 `--` 分隔参数。工具返回成功不等于页面启动或原生加载成功。
7. 从当前宿主的 `/proc` 文件描述符重新定位日志，避免写死本次 PID/日志名。运行中的日志先在设备上复制为独立快照，再拉取；仅采集本次测试的必要记录。
8. 验证 `helloworld target: cvi` 的真实返回、报告中的元数据及页面显示；截图使用新路径，必要时比较字节。不要触发业务网络、权限申请或用户数据测试。
9. 退出本次测试应用，只清理确认属于本次新建的内容；任何卸载或持久化改写都先核对范围和备份，不能为了恢复默认页面杀宿主进程。

注意：页面静态导入原生模块，若导入/链接阶段就失败，`mounted()` 尚未执行，不会产生 helper 的错误报告。六项测试覆盖的是**原生调用失败**，不覆盖**原生模块加载失败**；后者必须结合宿主日志确认。不能因缺少报告就判定设备正常。

## 审查与回滚

- 已完成独立只读源码审查，限定变更内未发现阻塞性缺陷；真实渲染仍待验收。
- 已有上述测试应用和临时文件；连接恢复后先验证当前前台状态，再核对并尝试文档中的自身退出 API（实际权限尚未验证）。仅清理本轮确认归属的内容，不盲目卸载、删其它目录或杀宿主。
- 源码回滚只能撤销本次列出的变更；原有未提交内容必须保留。不要对整个工作区执行 reset/restore。
- 未提交或推送；构建产物只留在忽略目录。

## 资料

冲突时优先核对 Cloudpan，其次样例 miniapp，最后上级 SDK；其它型号的经验只能作为线索。

- https://github.com/POSC-PMC/DictionaryPen-Notes
- https://github.com/POSC-PMC/DictionaryPen-Notes/blob/main/wanfeng74/全平台/词典笔开发经验总结.md
- https://github.com/penosext/Cloudpan
- https://github.com/penosext/miniapp
