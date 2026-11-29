# X7P 单包验收应用

这个示例由 SDK 脚手架生成，增加了三个独立页面；一次安装即可验包、执行原生计算、测内存与一次明确的持久化，并读取电量。只使用已确认空闲的测试 appid；不要在其他笔直接照搬 appid。构建方式见[命令行指南](../../packages/cli/README.md)。

| `miniapp_cli start <appid> <page>` 的 page | 行为 |
|---|---|
| `index` | 时间戳生成 uint32 输入，应用从随包原生模块取得结果，在屏幕和 `[pensdk-conformance]` 日志核对输入、期望和实际值。无磁盘操作、无网络。 |
| `perf` | 只测空白和内存更新各 24 个定时间隔，16 ms 为目标间隔；输出最近秩 p50/p95/max、SDK 读写调用数。 |
| `singleCommit` | **显式写操作，不是普通启动入口**。在测试 appid 使用专用键 `pensdk.benchmark` 提交一次合成数据；测量后读回核实。单样本仅是本次观察，不用于估算尾延迟；不得对生产 appid 执行。 |
| `power` | 只在进入本页后调用随包只读模块读取电量百分比，无后台轮询或系统设置修改。 |

先用 `doctor`、`test`、`build`、`verify`，再按[设备规程](../../docs/device-ops.md)真机验收。`miniapp_cli start` 的 appid 与页面之间只有空格，不加 `--`。包构建本身不会连接或改动设备。
