# 核心 API（0.1）

`import {createPenSDK, createViewport, createPageScope, SDKError} from '@dictpen/sdk'`。基础入口不导入任何设备模块。在普通 JS 中调用 `createPenSDK({falcon:$falcon})` 即可使用核心；仅声明 native 的包才导入 SDK 自带的 `pensdk_native` 并以 `native` 传入。可选域按应用需要导入；API 命名尽量接近 Node，不承诺 Node 的系统权限和模块兼容性。

| 接口 | 行为与边界 |
|---|---|
| `device.info()` | 返回固件报告的 `model, falcon, api, width, height`，未知为 `null`；尺寸单位为屏幕像素。不按 adb product 或面板尺寸猜机型。 |
| `supports('域.方法')` | 检查当前绑定的具体方法，不读盘、不打开硬件。返回 `true` 不代表已授权，也不代表已在该固件跑过验收。 |
| `native.challenge(value)` | 同步，严格接受 `0..4294967295` 的整数，同范围返回；无 JS 替代结果；缺库 `ENOTSUP`，宿主异常 `EIO`。只用于 ABI/包校验，不是签名或密码学。 |
| `layout.viewport(options)` | `width,height` 为实际屏幕尺寸，`designWidth,designHeight` 是设计尺寸；用同一 `scale` 等比居中。不强制屏幕旋转。尺寸变化时重建并一次性替换布局。`toScreen`/`fromScreen` 处理设计坐标与字距、留白，`fromScreen` 在内容外返回 `null`。`toRaw` 对屏幕坐标使用当前设备已校准的 2×3 仿射矩阵，缺标定 `ENOTSUP`。本 API 不产生输入事件。 |
| `page.scope()` | 页面自行在 Falcon `onShow/onHide/onUnload` 里调用 `emit('show'/'hide'/'unload')`；重复同态不派发。`on` 返回退订；`own(cleanup)` 注册逆序清理（返回值是撤销注册）；`guard(fn)` 在销毁后丢弃旧回调；`after(ms,fn)` 注册可取消计时器。`dispose()` 幂等，隐藏不等于销毁。不要让 JS 异常或业务回调逃逸到宿主；不能从进程级崩溃恢复。 |
| `kv.stage/peek` | 内存暂存，不读写设备。键为 1–64 位 ASCII 字母、数字、`_.-`，`__pensdk`、`pen_sdk_` 前缀保留。最多 32 键，每值最多 8192 个 UTF-16 码元。超限 `ENOSPC`。同键后写覆盖，进程退出会丢失。 |
| `await kv.flush()` / `await kv.read(key)` | 前者显式、串行地提交快照并返回已提交键数，不保证跨键事务；失败只保留未完成数据，旧提交不覆盖新暂存。并发 flush 返回 `EBUSY`。后者只读取已持久化的字符串，不隐式调用 flush。两者会触盘，不放在交互回调里。 |
| `time.now()` / `time.iso(ms)` | Unix epoch 毫秒 / UTC ISO 字符串；不校准设备时钟。 |
| `diagnostics.record(code)/snapshot()` | 保留最近 32 个允许的错误码，写满覆盖最旧项。不接受任意日志、URL、消息或令牌，不写文件、不上传。 |

核心输入不合法为 `EINVAL`，关闭的资源为 `ECLOSED`。其他域共用 `EIO`、`ENOTSUP`、`EACCES`、`ETIMEDOUT`、`ECANCELLED`、`EINTEGRITY` 等稳定码；业务判断用 `error.code`，不匹配翻译后的 message。后续新增可选方法为向后兼容；修改单位、默认持久化语义、权限或错误含义必须升主版本。

```js
const sdk = createPenSDK({falcon:$falcon})
const page = sdk.page.scope()
page.on('unload', () => { /* 释放本页资源；不要在此假设可异步写完 */ })
sdk.kv.stage('font','large')        // 不触盘
// 用户确认保存时（非滚动、动画、输入循环）：
await sdk.kv.flush()
```
