# X7P 电池百分比（可选）

`readPercent()` 同步返回 `0` 到 `100` 的整数。`0` 是有效电量，不是错误。只需要百分比时使用此接口；它没有充电状态、低电提醒、电源控制或通用文件访问能力，不能替代要求 `charging` 的 `media.battery.get()`。

## 应用使用

在应用 `package.json` 的 `pensdk.capabilities` 中显式加入 `power.battery`（目标 `pensdk.platform` 为 `x7p`），再从入包的页面使用：

```js
import nativePower from 'pensdk_power'
import { createPower } from '@dictpen/sdk/power.js'

const power = createPower(nativePower) // 尚未读取
// 例如在用户点“查看电量”时调用，而不是在渲染中调用。
function showBattery() {
  try { return `${power.readPercent()}%` }
  catch (error) {
    if (error.code === 'ENOTSUP') return '电量不可用'
    throw error
  }
}
```

不选配的构建不要静态导入 `pensdk_power`；可只导入 JS 包装，`createPower().readPercent()` 会抛 `SDKError`，`code` 为 `ENOTSUP`。未入包的原生静态导入是模块加载错误，并非一个可用的空后端。已选配构建也可从原生模块命名导入 `readPercent`；两种原生导出使用同一零参数函数。

| 结果 | 含义 |
|---|---|
| `0`…`100` | 一次显式调用读到的电池百分比，不推断是否充电。 |
| `ENOTSUP` | 未注入后端，或固定节点无法打开、读取或关闭（包括应用权限不足）。不尝试其他节点或命令，不用上次结果替代。 |
| `EINTEGRITY` | 节点可读但不是规定的百分比，或注入端口返回的不是范围内整数。不做截断、钳位或字符串转换。 |
| `EINVAL` | 传入了任何参数；在打开节点之前拒绝。 |

## 读的是什么

该后端只打开 `/sys/class/power_supply/battery/capacity`，只读，关闭描述符，不枚举目录、读取 `ac`/`usb` 或向 sysfs 写入。接受标准十进制 `0`…`100` 和可选的单个结尾 LF；按字节长度验证完整内容，拒绝空值、前导零、符号、空格、小数、内嵌 NUL 或尾部垃圾。每次读取最多取 5 字节（比最长合法内容多一个字节，用来拒绝过长输入）。

**sysfs I/O 不等于磁盘文件 I/O，也不等于零成本。** 这是同步的内核属性读取，可能等待驱动。模块加载和创建包装不读取；没有后台任务、缓存、轮询或定时器。只在用户请求或低频的明确操作时调用，不放在触摸、动画、渲染、音频/视频帧或其他热路径中。

## 依据与验收边界

- 本地 X7 Pro 硬件记录给出的设备树标识是 `rockchip,rk3562-y02-v10`；本仓库[机型资料](../profiles/x7p.json)记录了 Linux/AArch64 目标。SoC 和内核版本本身不能证明电量节点的名称或访问权限。
- 已查阅的通用 SDK `jsapi_power/JSPowerImpl.cpp` 中，`getInfo()` 将 `batteryPercent` 写死为 `66`、`isCharging` 写死为 `false`。这不是 X7P 电量证据，本后端不调用它。
- 本次指定的 X7P 已完成应用内实测（Falcon 1.6.3 / API 1）：`readPercent()` 返回 100，调用前后从固定节点独立读得 100、100。[电量页截图](../evidence/x7p/offline-1795924076/02-power.png)及[验收记录](../evidence/x7p/acceptance.md)可复核。这个单点结果不验证充电状态、低电提醒、其他电量区间或其他固件；不据此自动启用其他机型。
- 真机验收应由获授权的主会话在普通应用身份下显式调用一次，记录该固件、应用包摘要、结果或错误码，与同一时间窗口的只读节点结果比较；不改权限或节点内容，不要求电量恰好为某个预设数字。

## 维护者构建与验证

独立清单位于 [`prebuilds/x7p/power/manifest.json`](../prebuilds/x7p/power/manifest.json)。选配时将其校验的 `libjsapi_pensdk_power.so` 放入 `libs/arm64/`，并随包保留同目录 `NOTICE.txt`；这不是对原有 ABI challenge 库的替换。用户安装应用不需要编译器。维护者在仓库根目录运行：

```sh
python -I native/power/build.py --sdk /absolute/path/to/iot_miniapp_sdk --out /absolute/path/to/separate-power-output
node --test tests/power.test.cjs tests/native.test.cjs
```

构建使用本地 Zig 与 SDK 头文件，不连接设备；不指定 `--out` 时仅更新电量子目录。专测检查 JS 错误与调用次数、原生读取器的短读和异常路径、ELF 架构/导入/导出和摘要。原生读取器用主机 C 编译器运行；若 CI 显示该项跳过，请设置 `CC` 后重跑。使用与清单相同的工具版本和头文件，可比较独立输出与发布物摘要。
