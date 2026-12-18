# X7p：POSC-PMC / PenScheduler 融合实测

日期：2026-12-18。设备名称 X7p 来自操作方，本次结论绑定下列 SKU、运行库指纹和独立测试包，不推广为所有同名设备、OpenFalcon native 或 PenScheduler 完整系统功能通过。

## 环境与构建身份

| 项目 | 本次证据 |
|---|---|
| SKU | `OVERHEAD_Y02_SKU_CHN_PLUS` |
| OS / 内核 | Buildroot 2021.11；Linux 5.10.160 |
| 原厂宿主 | AArch64 ELF64、小端；`/lib/ld-linux-aarch64.so.1`；glibc 2.36 |
| 页面运行时 | Falcon 1.6.3；API 1；model 自报 `IoT Miniapp` |
| 逻辑画布 | 页面实际回执与截图均为 936×280 |
| 固件发行版本 | unknown；未将 OS 版本或其他任务记录补作发行版本 |
| 被测 SDK | 实现源码修订 `243765f7ff772101c27e4300628ec74068bf4295`；基础为 `bddbe1e1d049374ba660dd60718d7b40bc97dbc7`。隔离工作树仅加入本轮 OpenFalcon / PenScheduler 增量，原工作区的其他未提交改动未带入最终构建 |
| 工具 | SDK Node 24.18.1；Falcon 编译进程 Node 18.20.8；aiot-vue-cli 1.0.32；falcon-ui 1.0.3 |
| 应用 | `SDK Contract Test`；AppID `8000000000000986`；版本 **0.1.3** |
| 打包配置 | `aarch64` profile；QuickJS `20200705`、bigNum=false；纯 JS，无 native ELF |
| AMR | 55916 bytes；SHA-256 `e0ccdef6cb5a3b0417dc02a251896c54c13ce533cf78eec327fee15e62fda5ff` |
| 实际活动包 | 最终为 b 槽，安装 manifest 的 appid/version 与上述一致；备份字节码 size/MD5 与 manifest cert 一致，首字节为 1 |

设备指纹：

- `/usr/bin/miniapp` SHA-256：`fb968132427c28c603cce11ff49e20966b0689fdeb40a213772cde5dd78af8ba`。
- `/usr/lib/libfalcon.so`：`372e4792c8608e5bed8c05627a6ba6716eb62a4cc336f3adafbd758b92cbb7af`。
- `/usr/lib/libquickjs.so`：`97d08b9b58276c3a7fcb09d8d04c141e6042601bedcdb9784d1af54b24195c7a`。
- `/bin/miniapp_cli`：`6a61082d6f5d83087321204c2bd7bccd288483ae38cb95c8c15bda924f8caf86`。

这些哈希描述软件，不包含序列号、账号或设备私密标识。测试前后未修改系统库、时钟、全局帧率、启动保持、GPU/CPU 策略或其他应用数据。

## 方法与结果

先核对 ADB 唯一目标及固件指纹，再确认该 AppID 在包根和数据路径均未占用。以 [独立设备测试源码](../examples/openfalcon-device-test/README.md) 构建，审计 AMR 路径、证书、CRC、appid/version 和整包 SHA-256，传输后复核设备文件 SHA-256。CLI install/start 返回 0 后，另行检查业务存储回执和显示证据。

最终包来自隔离 PR 工作树，不使用其他未提交改动的构建输出。对这个确切 0.1.3 包完成两次进入/退出：

| 验收 | 第一轮 | 第二轮 |
|---|---|---|
| 私有报告的 run | 5 | 6 |
| 业务检查 | **14/14** | **14/14** |
| 前次二进制 `00 ff 01 80` 与中文文本恢复 | 通过 | 通过 |
| 唯一新路径截图 | 已取得 | 已取得，显示 PASS 14/14、Entry 6 |
| 正常退出后的应用树 | 不含测试 AppID | 不含测试 AppID |
| 宿主 PID | 与重连后基线相同 | 与重连后基线相同 |

run 从此前阶段的 4 继续到 5/6，因此没有通过重新初始化存储掩盖恢复失败。两轮都保留原文件内容与测试标记。两次退出均用正常应用接口，未终止共享 miniapp 进程。

14 项由三类证据组成：

- **10 项设备内 JS 契约**：未知模块与元数据、构造惰性、实时 profile fixture、能力声明隔离、内存 KV 的 null/空值/Unicode、NUL 拒绝、写后读回发现无操作、共享卷并发、损坏卷保护、页面 scope 取消。这里的内存 storage fixture 没有被记作 OpenFalcon native。
- **3 项原厂运行时/真实存储**：逻辑视口读取、原生 positional KV 中文往返、原生 storage 上私有卷二进制/Unicode 跨进入恢复。
- **1 项真实 timer 证据**：应用自己的定时回调经现有 createBenchmark 采样，再交给新增 summarizeFrameSamples 计算，未请求宿主调帧。

最后一轮的截图仅包含本轮测试界面：

![0.1.3 最终包第二轮：PASS 14/14，Entry 6](images/x7p-sdk-contract-test-20261218.png)

## PenScheduler 补充能力的实测

| 数据 | 第一轮 | 第二轮 |
|---|---|---|
| source | timer | timer |
| 实际间隔 ms | 17, 16, 17, 17 | 16, 17, 16, 17 |
| meanMs | 16.75 | 16.5 |
| callbackHz | 59.70149 | 60.60606 |
| targetFps 分析预算 | 60 | 60 |
| readbackFps / presentationHz | null / null | null / null |

预算 60 不会写入 max_fps。这里计算的是四个 timer 间隔的平均回调频率，不是屏幕实测 FPS、面板刷新率、完整性能基准或 PenScheduler 全局调帧效果。没有配置/引擎读回时保持 null。

## 退出、截图与证据边界

调试阶段曾出现 CLI 返回成功后截图仍是旧测试帧，随后 capture 返回空帧；`captureFB` 返回 `ret=-1` 且未生成文件。仅凭这些图像不能判断页面是否还存活或物理屏幕黑屏。后续通过本应用业务计数、安装身份和应用树诊断交叉验证；最终 0.1.3 两轮重新取得可见测试页。

补充记录确认原生 miniapp.appid 实际返回正确的字符串。早期对身份 getter 的怀疑未被证实，不能写成平台缺陷。示例最终使用 staging package.json 中与 manifest 同源的身份退出，使 `--appid` 覆盖也不会误关默认示例 AppID。CLI 入口使用当前固件实测的 `start <appid> <page>`，没有在 page 前插入 `--`。

应用树来自 `miniapp_cli memoryApp`。该诊断会执行 allocator trim，因此只用来确认测试应用条目消失，不将其堆大小作性能对比，也不据 PID 稳定或条目消失声称“无内存泄漏”。

本次没有实指触控、实际听音、摄像、录音或系统 IME 验收；没有运行 OpenFalcon native、fpsctl、PenScheduler 保持助手或全局调帧。仅原厂宿主中的 SDK 契约、真实存储和 timer 统计通过。

## 0.1.4 追加来源后的最终补验

1232RvE 公开项目与 Stars 审查完成后，新增 `sniffAudioHeader`，隔离分支重新严格类型检查、编译及 **210/210 根测试通过，0 失败、0 跳过**。源码保持本轮增量范围，未带入原工作区既有媒体/页面修改。

本次 0.1.4 被测实现修订为 `6e313e3`（随后仅补充本行证据标记）。

最初复用已经卸载过的 AppID `8000000000000986` 安装 0.1.4，安装/启动返回 0，但页面 ERROR，且首次原生 storage 写入未生成 preferences 文件；探针尚未执行完整检查。当前没有取得足以确认根因的宿主错误，不能归因于某一缓存实现。这个失败不计为通过，也未通过重启共享宿主修复。

对照只改变 staging AppID，使用已核对空闲的 `8000000000000979`，SDK/探针代码完全不变。最终包版本 **0.1.4**，56893 bytes，SHA-256 **`5d9a18d17399d259b679f1062312b6bd85cdfe56256c37a731ed4b3a2128c117`**；设备传输哈希一致。安装后活动 a 槽的 appid/version、字节码 size/MD5 与 manifest cert 一致，首字节仍为 1。

两次完整进入/退出均 **15/15 通过**，run 为 1→2；第二次恢复第一轮写入的二进制与中文文本。新增设备 JS 检查使用精确偏移 DataView 返回 flac、截断样本 unknown、AAC 同步头 unknown、已知受保护容器前缀 ncm；只验证合成字节识别，没有歌曲解密或听音。

![0.1.4 第二轮：PASS 15/15，Entry 2](images/x7p-sdk-contract-test-20261218-v014.png)

两轮 timer 样本均为 19/17/16/17ms，mean=17.25ms，callbackHz≈57.971，presentationHz/readbackFps 保持 null。该短窗口仅验证统计功能，不是性能对比。两次退出应用树均不含新测试 AppID，shared miniapp PID 与此前相同；`--appid` 覆盖也由 staging 身份退出得到实际验证。

两份自有测试包目录均已备份到本地忽略目录，校验成功包 manifest/字节码和两轮报告后，正常卸载本轮创建的两个 AppID，均 ret=0，包目录均已移除。本轮列明的 `/tmp/posc-sdk*` 文件逐个清理，无同前缀残留。旧身份卸载后重装的首次存储失败仍是未定位的固件/运行时边界，不宣称此路径已修复。

## 离线验证与清理

隔离 PR 分支严格类型检查和 TypeScript 编译通过，**206/206 项根测试通过，0 失败、0 跳过**。包含新增 OpenFalcon 契约、frame evidence 统计、设备探针/身份保护与 CLI/build 注册回归；四个 frame 统计测试和设备探针扩展均先观察到缺失功能失败，再实现通过。AMR 为纯 JS，审计时未错误要求存在 native ELF。

原始截图、测试包、自有应用备份、私有存储快照、安装 manifest 与完整诊断日志保存在本地 Git 忽略的构建证据目录。公开只保留必要事实和上面的自有测试界面，不提交序列号、其他应用界面、全量应用树、固件、AMR 或字节码。

清理已核对：保存并校验本轮自有应用完整备份后，正常退出并仅卸载本轮创建的测试 AppID，卸载 ret=0，包目录已移除，共享宿主仍为同一 PID。本轮核对过的 `/tmp/posc-sdk*` 临时文件逐个明确列出并非递归清理，结束后同前缀无残留。原有应用和数据未作为清理或回滚对象。
