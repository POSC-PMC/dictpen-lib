# 独立设备契约测试

这个示例在原厂 Falcon 页面中执行 SDK 的纯 JavaScript 契约检查，并通过该设备真实的 `storage` 模块验证 KV/私有卷。内存 `getItem/setItem/keysSync` fixture 只验证适配层在设备 QuickJS 上的行为，**不是 OpenFalcon native 验收**。屏幕和存储报告始终标记 `OpenFalcon native: untested`。

默认 AppID 为 `8000000000000986`。安装前核对所有包根、数据目录及应用索引；若已占用，选择独立身份，修改示例 package 或使用 SDK build 的 `--appid`，不得覆盖既有应用。退出使用与安装 manifest 同源的 staging package 身份，包含 SDK build 的 `--appid` 覆盖值，不依赖原厂 native `miniapp.appid`，也不会退回默认 AppID。该示例仅适用于已确认具有 `miniapp`、`storage` 及相应 Falcon API 的固件。

## 构建

先从 SDK 根目录编译 TypeScript，再为示例安装本地 SDK、`falcon-ui 1.0.3` 和 `aiot-vue-cli 1.0.32`。复制 `dictpen-lib.example.json` 为未跟踪的 `dictpen-lib.json`。提供的 `x7p` 是本次设备的显式候选 profile，不是机型自动匹配表；移植前核对实际 ABI、QuickJS 和 BigNum 配置。

```powershell
node node_modules/typescript/bin/tsc
Copy-Item examples/openfalcon-device-test/dictpen-lib.example.json examples/openfalcon-device-test/dictpen-lib.json
pnpm --dir examples/openfalcon-device-test install
node dist/cli/index.js build examples/openfalcon-device-test --target x7p --node <Node18可执行文件> --falcon-cli <aiot-vue-cli/src/cli.js>
```

构建路径仅在已忽略的 build/dist 中。包为纯 JS，不包含 native ELF；AMR 审计时不要要求必须存在 ELF。内容证书、包哈希、字节码读取、模块求值、native 实际返回和画面分别验证。

## 运行和回执

1. 记录唯一 ADB 目标、固件/宿主指纹、包 SHA-256 和实际空闲 AppID；ADB 命令显式 `-s <serial>`。
2. 传输后核对 SHA-256，使用目标固件的 `miniapp_cli install <amr>`，检查 JSON `ret`。
3. 用该固件已确认的 `miniapp_cli start <appid> index` 进入页面；检查业务报告及唯一新路径的截图。不要把 CLI ret=0 当作测试通过。
4. 用 Exit test 按钮或 `miniapp_cli start <appid> exit` 正常退出，只关闭当前应用。再次进入，确认 run 递增、私有卷字节/Unicode 恢复和 15/15 检查通过。至少执行两次完整进入/退出。退出状态须有独立的应用树证据；截图可能保留旧帧，CLI 返回 0 也不足以证明退出。
5. 正常退出后，在设备端将本应用 preferences 文件复制为稳定快照再拉取。当前 X7p 样本文件位于包目录的 `data/storage/preferences.json`，其他固件需重新核对。`posc_x7p_report` 是 JSON 字符串，`posc_x7p_runs` 是计数；不要修改或采集其他应用的数据。

第一轮创建自有测试卷；后续轮次必须读取先前二进制 `00 ff 01 80` 和 Unicode 文本，读取失败不会自动初始化覆盖。run 标记损坏时拒绝继续，不清理或重置存储。示例不发送网络请求、不录音、不启动系统服务、不测试用户账号。

新增的定时采样只运行应用自己的四次 16ms 定时回调，并通过 `summarizeFrameSamples` 保留 source=timer。分析预算 targetFps=60 不会修改宿主帧率；回调频率不能称为上屏 FPS，未知引擎读回和呈现频率仍为 null。

0.1.4 增加 `sniffAudioHeader` 的设备内检查：DataView 精确偏移、截断样本、AAC 拒绝路径及受保护容器前缀均使用合成字节，不读取歌曲或调用解密/播放器。

截图只能证明捕获到的合成帧；物理屏幕、手指触控及听音需要相应独立证据。正常退出和宿主 PID 稳定也不等于内存无泄漏。当前实测范围与清理结果见 SDK 文档中的 X7p 记录。

测试完成先保存本应用必要证据，再正常退出；只有确认应用是本轮创建时才可卸载它及其私有测试数据。构建产物、设备原始日志、序列号和凭据不得提交。
