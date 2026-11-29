# 媒体、输入和设备事件

`createMedia(options = {})` 创建一个页面作用域。创建和 `supports('分组.方法')` **不加载原生模块，不访问设备、不订阅、不申请授权**。方法的存在仅表明本次注入的接口足以调用，不证明机型已验证、文件可播放、资源空闲或已获授权。默认所有宿主能力均不可用。这里的测试仅在主机运行，未操作 X7P 或其他真机。

```js
import { createMedia } from '@dictpen/sdk/media.js'
import { createPenSDK } from '@dictpen/sdk'

// 只在明确提供系统 IME 的机型入口引入相应模块。其他机型不要静态依赖它。
import globalModule from 'global'
const media = createMedia({ falcon: $falcon, bindings: { global: new globalModule.Global() } })
const sdk = createPenSDK({ modules: { media } })

// 从“编辑”按钮的点击回调调用；不是 mounted 钩子。
async function onEditClick(currentText, applyText) {
  if (!sdk.supports('media.keyboard.open')) return
  const edit = media.keyboard.open({ initialText: currentText, maxLength: 120 }, { userGesture: true })
  const result = await edit.result
  if (result.status === 'confirmed') applyText(result.text) // 包括用户确实清空时的 ''
}
// 页面隐藏、卸载、用户撤回许可时立即发起释放；重新展示时创建新的 media。
async function onPageLeave() { await media.dispose() }
```

## 能力边界（团队表 A 列）

| 行 | 对外方法 | Falcon 有证据的路径 / 缺失行为 |
|---|---|---|
| A4 摄像头 | `camera.capture(action)` | **仅机型端口** `ports.camera.capture(signal)`。一次性用户快门，返回内存 `{mimeType,bytes}`（JPEG/PNG，最多 16 MiB）；不打开常驻预览、不轮询帧、不落相册。MPP `vishow` 是显示且无配套停止证据，不当作拍照。 |
| A5 扫描文字 | `scanner.subscribe(listener, action)` | **仅前台实时文字端口** `ports.scanner.onText/offText`，回调 `string`，最长 8192 个 UTF-16 码元。只接入由用户发起的本页扫描结果，不读历史。普通输入框不能证明收到 OCR。 |
| A9、A29–32 键盘/输入 | `keyboard.open(options, action)` → `{result,close,destroy}` | 机型 `Global.startTextEdit(JSON字符串)` / `closeTextEdit()`；绑定 `Global.textEditFinished.on/off(handler)` 和/或 `$falcon.on/off('textEditFinished', handler)`。至少有一条可完整注销的通道才支持。 |
| A10 视频 | `video.open(path,{x,y,width,height,decoder?,loop?})` → 播放句柄 | 注入 `new mplayer()` 的实例；映射到 `open({filename,decoder,loop,pos_x,pos_y,pos_w,pos_h})`。不会自动 `start()`；句柄 `start()/pause()/close()` 均为 Promise。`start` 和 `pause` 独立判断，可分别查询 `supports('video.start')`、`supports('video.pause')`。仅本地文件，非流媒体。 |
| A11、A37 音频/状态 | `audio.play(source)` → 播放句柄；`audio.onState(fn)` | `smta.play(source,0)` 播放本地绝对路径或 HTTP(S)，可用编解码器、在线访问受宿主约束；否则 `new audio()`（来自 `mpp`）的 `open/play({filename,flag:1})/close` **仅接受本地 MP3**。句柄的 `pause()/resume()` 仅转发真实 `smta` 方法；`close()` 停止/释放。状态来自 `smta` 发布的 `start/pause/resume/finish/stop/error`，不伪造 MPP 状态或完成时间。 |
| A38 录音 | `recorder.start({format,fileName,maxDurationMs?},action)` → `{stop,cancel}` | **仅端口** `ports.recorder.start/stop/cancel`。`stop()` 是唯一提交输出的操作，返回 `{fileName,format}`；`cancel()`、到时、退出页面只丢弃。没有把 ASR 的 push-to-talk 当成录音到文件。 |
| A39 外放/耳机切换 | `audio.setOutput('speaker'\|'headphones',action)` | **仅端口** `ports.audio.setOutput`，按系统设置处理。MPP 的 `audio.open()` 或 `setvol` 均不等于路由切换。 |
| A40 剪贴板 | `clipboard.readText(action)` / `writeText(text)` | **仅端口** `ports.clipboard.readText/writeText`，每个方向独立探测。读操作单独授权。只处理文本（最多 65536 个 UTF-16 码元），没有后端时不以内存变量冒充系统剪贴板。 |
| A41 提示音 | `tones.play('notice'\|'confirm'\|'error')` → 播放句柄 | `options.tones` 逐音色映射到随包本地 MP3。`smta.play(path,1,1)` 使用提示音模式并允许恢复之前的音乐；MPP 路径以立即播放模式播放同一资源。缺资源/播放器为 `ENOTSUP`。两者都**不是读取或选择 ROM 内置音色**。 |
| A43 电量/低电 | `battery.get()` / `battery.onLow(fn)` | `power.getInfo()` → `{percent:0..100,charging:boolean}`；`power.on('low',fn)` → `{percent}`。不主动查询、不根据定时器制造低电事件。参考 SDK 的 `JSPowerImpl.cpp` 固定返回 66，**不可作为真实电量后端使用**；机型集成方须提供有效绑定。 |
| A35 网络变化 | `network.onChange(fn)` | `wifi.on('connected'/'disconnected',fn)` → `{type:'wifi',online:boolean}`。这是 **Wi-Fi 链路**，不等同于蜂窝/以太网或互联网可达。仅监听变化，不造初始快照；不扫描 AP、不读取配置、凭据或 SSID、不联网探测。 |

所有有返回值的 I/O 方法均为 Promise；`supports`、`keyboard.open`、订阅/取消订阅是同步方法。操作句柄只属于本次调用，不调用全局 `off(name)`。播放成功表示宿主接受播放命令，不表示已经播完。`audio.onState` 接收注入播放后端的事件流，不携带文件名或播放 ID。原生发布对象按真实 `on(topic, fn) → 整数 token`、`off(token)` 注销，**区别于** `$falcon` 使用同一个回调函数注销的形态。

## 输入会话细节

- `keyboardType` 为 `text`（默认 `ZhCNPreferred`）、`chinese`（`ZhCNOnly`）、`english`（`EnUSPreferred`）、`symbols`（`SymbolsPreferred`）。数字可以作为普通文本输入；若要求专用数字布局，只有目标 IME 已确认 `NumberPreferred` 并显式传 `bindings.numberKeyboard:true` 才支持 `number`。这不是数字校验器。
- `initialText` 默认 `''`，不得超过 `maxLength`（1–2000，默认 2000）；`placeholder` 默认 `''`，上限 256。单位是 JS 字符串 UTF-16 码元。`timeoutMs` 默认 120000，范围 1–600000 毫秒。在一个 JS 运行时只允许一个未结算的 IME，重入为 `EBUSY`。
- 兼容纯文本、JSON 结果串、对象、`(uuid, payload)` 和 FalconEvent `data` 包装。读取已知文字字段（如 `contents/text/value/jsonData`），拒收不匹配的 UUID；只有 UUID 或未知对象则继续等，不把对象变成 `"[object Object]"`。没有 UUID 的固件只能靠单会话与精确解绑隔离；不能从匿名广播推断来源，集成方须确认结果事件仅用于本前台会话。
- 确认返回 `{status:'confirmed',text}`；系统取消或 `close()` 返回 `{status:'cancelled'}`，不覆写初始值。`destroy()` 或页面释放导致 `result` 拒绝 `ECLOSED`；超时报 `ETIMEDOUT`。两条回传通道只结算一次；退出时解绑和清理计时器。不调用语音输入、不控制 IME 的麦克风。
- 公开页面 `<input>` 支持 `value/placeholder/maxlength` 以及 `input/change`；`<textarea softInputEnable>` 是页面声明，不是可编程结果会话。miniapp 的 `softKeyboard.vue` 是另一个应用内页面，不自动导航到它，也不把它当系统键盘。若只要本地控件，直接使用页面组件即可。

## 机型集成、授权与释放

1. `bindings` 是机型入口提供的**实例**，不是 SDK 猜测的全局名：`global` 为 `global.Global` 实例；`mppAudio` 为 `import { audio } from 'mpp'` 的 `new audio()`；`mplayer` 同理来自 `'mplayer'`；`smta/power/wifi` 为目标端已核验的发布对象。实例在该页使用期间必须有效。特别是 `smta.stop` 可能作用于整个播放器，**不能把不具备独占播放权的公共实例交给这里控制**。不知有无导出，就不传。SDK 不复制或编译参考模块。
2. `ports` 是 SDK 定义的跨机型契约，**不代表固件原生导出**，接口见 `media.d.ts`。对摄像、扫描、录音、剪贴板读取、切换音频输出，要求当前 `action.userGesture === true`，以及受信任宿主 `authorize(permission, action)` 对本次调用同步返回严格 `true`。权限字符串分别为 `camera/scan-text/microphone/clipboard-read/audio-output`。该标志本身不是授权；宿主必须验证真实前台动作及用户刚刚授予的用途（可用宿主签发的一次性对象，校验身份后消费）。不得给 `authorize` 配恒真函数，不能让页面伪造同意；异步权限 UI 应先确认再由用户触发调用。SDK 不缓存许可，也不自动触发采集、读剪贴板或改设置。
3. 摄像端口仅做一次快照：**打开设备前**注册 `signal.onCancel` 以中止快门、释放资源；无论成功、失败还是取消都必须完成清理并结算 Promise。扫描端口必须使用可撤销、无历史回放的前台事件；`offText(fn)` 须准确移除同一函数。无这些保证则不要注入。回调中不做主动磁盘 I/O，不缓存、记录或上传输入文本、图片、音频与剪贴板。
4. 录音仅允许 `wav/mp3/aac` 及与格式一致的单一文件名（ASCII 字母、数字、`_`、`-`，主体最多 64 字符）。`formats` 可声明可用格式，传入未声明格式时在开始前报 `ENOTSUP`；未声明列表的端口也必须主动拒绝不支持的格式，不能把扩展名当转码。目标只允许在本应用输出目录；端口负责空间、冲突、无覆盖、原子提交和清理。只在显式 `stop` 成功时报告实际输出，**不能在 start/cancel 时持久化**。`maxDurationMs` 默认 60000，上限 600000；宿主也必须限制时长（JS 被挂起时计时器不可靠），能中止未完成的 `start`，并保证 `cancel` 及被中断调用都最终结算。
5. 视频坐标/尺寸以像素计，`x/y` 为 0–32767，`width/height` 为 1–32767；`decoder` 为 0 硬解、1 软解、2 自动（默认），`loop` 默认 `false`。源地址最长 4096；本地传应用可访问的绝对路径，不是设备节点。不要向可能由宿主记录的媒体地址加入凭据；应用与机型适配层负责限制媒体来源与网络政策。播放媒体属于显式的文件读取/网络访问，并不承诺播放器自身不触盘。
6. 订阅返回幂等 `off()`，业务应在页面隐藏时退订；作用域 `dispose()` 立即拒绝新操作并屏蔽晚到结果，返回等待宿主安全释放的 Promise。音视频句柄的 `close()` 和录音的 `cancel()` 幂等。`operationTimeoutMs`（1–600000 毫秒，默认 30000）限制打开会话及一次性调用的等候时间。Falcon 未声明可安全中止未完成的播放器 `open`；超时时先报告，再等该调用返回后补 `close`，期间保持独占，绝不在晚到的 MPP open 之后开始播音。`dispose()` 不能强行证明卡死的宿主已经归还资源，控制命令及释放依赖宿主最终返回。

错误使用 `SDKError(code,message)`，按 `code` 分支：`EINVAL` 参数错误；`ENOTSUP` 缺少该方法、对应模式/资源或安全释放配对；`EACCES` 非当前授权动作；`EBUSY` 后端或会话正被占用；`ECLOSED` 已销毁；`ETIMEDOUT` 超时；`ENOSPC` 超过长度、容量或宿主空间；`ECANCELLED` 可由端口上报显式取消（普通 IME 取消是结果）；`EINTEGRITY` 宿主数据结构不符；`EIO` 调用或释放失败。不会把宿主异常中的敏感内容拼入错误消息。

## 核查依据与验证

- `G:/youdao/new_SDK/jsapi/bashi/mpp.md`、`mplayer.md`：方法、参数和成功码；`jsapi/ext/hello.md` 明确发布对象 `off(token)`；`app/event/global.md` 明确 `$falcon.off(name,fn)`。`jsapi/bashi/nm.md` 的配置读取含敏感字段，不作为网络变化来源。
- `G:/youdao/sdk/packages/core/src/text-editor.js`、`packages/types/global.d.ts`、`templates/app/src/pages/softKeyboard/softKeyboard.vue`；`G:/youdao/new_SDK/app/ui/input.md`、`textarea.md`。公开的机型输入代理示例不是 Falcon 全机型保证。
- `G:/youdao/sdk/iot_miniapp_sdk-master/jsapi/` 下 `jsapi_smartaudio`、`jsapi_wifi`、`jsapi_power` 的发布接口/事件定义，及电量演示实现；`G:/youdao/Pen-qq/src/pages/video/video.vue` 本身不具备通用 `<video>` 播放能力。
- `miniapp-1.2.11` 示例中 `jsapi/src/ScanInput/ScanInput.cpp` 实际轮询系统扫描历史且可能拉起另一应用，所以**没有使用** `ScanInput.initialize()`；`G:/youdao/Deepseek/app/src/services/camera.js` 使用设备节点/外部工具，也未作为公开摄像 JSAPI 使用。
- 主机复现：`node --test G:/youdao/pen-sdk/tests/media.test.mjs`。测试注入内存事件源/假播放器/假端口，覆盖调用签名、独立能力探测、权限拒绝、结果兼容、延迟/异常、取消和重复销毁，不打开媒体设备，不发起网络请求。
