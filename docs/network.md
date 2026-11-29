# 应用网络、传输任务与资源更新

`createNetwork(options)` 创建一个只属于当前应用的实例。未配置时没有可访问的源，也不会寻找全局 `fetch`、`WebSocket` 或固件模块。`net.supports('download.range')` 查询能力；装入 `createPenSDK({modules:{network:net}})` 后使用 `sdk.supports('network.download.range')`。**支持表示当前配置能够尝试，不表示该机型或服务器已验证。** 本模块的验证是本地内存适配器测试，不是 X7P/A 系列真机测试。

## 最小示例：不联网，下载并校验三个字节

```js
import { createNetwork } from './packages/sdk/network.js'
const net = createNetwork({
  appId: 'reader', allowedOrigins: ['https://example.invalid'],
  transport: {request: () => ({status: 200, body: new Uint8Array([97, 98, 99])})}
})
const task = net.download({url: 'https://example.invalid/demo', size: 3,
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', retries: 1})
const off = task.onProgress(({transferred,total}) => { /* 字节；只更新界面 */ })
try { const data = await task.result /* Uint8Array，不触盘 */ } finally { off(); net.close() }
```

## 逐项对照（团队原表「工作表1」）

| 行 | 公开操作 | 行为与边界 |
|---|---|---|
| A7 HTTP/HTTPS/WebSocket | `request`、`connectWebSocket` | 逐协议精确源授权；HTTP 与 WS 分开适配。不把表中“A系列有现成的”当成已集成。 |
| A22 文件上传任务 | `upload` | 显式选取本应用文件并传入字节；分块确认、进度、有限重试。未授权不发包。 |
| A23 断点续传 | `task.pause/resume/cancel` | 在已确认偏移续传；下载用精确 Range，上传用去重会话。仅同实例、同任务有效，不承诺杀进程后恢复。 |
| A24 上传任务队列 | `priority`、`ttlMs`、`maxTasks` | 优先级高者先执行，同级按入队顺序；过期任务从队列移除，含暂停、离线与在途。 |
| A25 上传结果校验 | `task.result` | 验证服务端确认偏移、相对逻辑路径、总字节数及 SHA-256；不把远端路径当本机路径。 |
| A26 文件下载任务 | `download` | 预期大小 + SHA-256；按块或整包 GET，有截止时间和重试预算。 |
| A27 下载临时目录 | `saveDownload`、`createDataDownloadStore` | 普通传输全程内存；只在显式保存时创建本应用 `tmp`，校验后排他迁入本应用 `data/`，不覆写。 |
| A28 安装包校验 | `download`、`getInstallHandoff` | 通用文件选强校验 SHA-256；`retries:1` 可在损坏后自动重下。独立数据域另有 MD5 兼容接口；更新信任不采用 MD5。整包检测与资源下载分离。 |
| A33 请求超时与重试 | `timeoutMs`、`retries` | GET 有限重试；上传仅在幂等分块协议中重试，普通 POST 不重放；离线时保留传输队列。 |
| A34 请求头统一管理 | `headersFor(origin)` | 显式、按源注入认证/令牌/已获准的设备信息；不自行采集设备字段或携带任何凭据。 |
| A35 网络状态监听 | `onNetworkChange` | 可信宿主推送布尔值。缺少来源时 `ENOTSUP`；不轮询、不推测、不把失败当离线。 |
| A36 下载与上传请求 | `download`、`upload` | 两者返回同形的 `TransferTask`；协议、授权和结果验证分开。 |
| A54 用户数据授权 | `authorizeUpload` | 绑定 app、目标、用途、大小、操作；只有明确返回 `true` 才发出上传、POST 或 WS 消息。 |
| A55 OTA 更新检测 | `checkUpdate`、`getInstallHandoff` | 只从固定可信 manifest 得出本应用资源和 app/SDK 发行信息；整包只交给正式安装流程，不自行下载或安装。 |
| A56 增量更新 | `stageUpdate`、`activateUpdate` | 复用已验证且大小一致的同摘要资源；仅下载变化的完整资源。不是脚本补丁、可执行差分或全盘替换。 |
| A57 版本降级 | `rollbackUpdate` | 只回退本实例上一个活动资源集，不降级系统、SDK 或应用代码。 |

## 权限和适配契约

- 有非空源清单时必须指定 `appId`（1–64 个 ASCII 标识符字符）。`allowedOrigins` 最多 64 个，只接受完整 `scheme://host[:port]`，可有结尾 `/`。协议、主机和端口共同决定授权，不匹配子域。`https` 不推导 `wss`。HTTP/WS 明文只有显式列入时才可用；涉及隐私时只配 HTTPS/WSS。
- URL 最长 2048 个 ASCII 字符；支持 DNS 名与规范十进制 IPv4、合法端口、路径和百分号编码的查询。拒绝用户信息、片段、反斜线、畸形转义、控制字符、非规范数字主机、IPv6 字面量及裸 Unicode。默认端口归一化。不依赖全局 `URL`、WebCrypto、Node、DOM 编解码器或系统 DNS 探测。
- `transport`、应用身份、源、认证头、用户授权 UI、存储和 manifest 信任根均由**可信应用初始化代码**装配，不得来自服务端参数。适配器必须在发送前禁用重定向；请求、WS 握手与分块均传 `redirect:'error'`。不能拿到最终 URL 后再“补查”，那时凭据可能已经发出。拒绝使用环境 cookie、代理认证或自动获取的设备标识。SDK 不是任意 JS 的沙箱；不要把用户数据拼进 GET URL、头或 WS 握手 URL 以规避上传授权。
- `request({url,method?,headers?,body?,timeoutMs?,retries?,purpose?}) → Promise<{status,headers,body}>`。GET 无请求体；POST 接收 `Uint8Array/ArrayBuffer`，包括无请求体的 POST 也要指定用途并取得授权。返回字节副本、规范小写响应头和真实状态；明确缺元数据的其他适配器可返回 `status:null`，不能用于校验下载/更新。3xx 拒绝，不跟随。普通 HTTP 的 4xx/5xx 返回状态供调用者处理；GET 仅对 I/O、超时、408/429/500/502/503/504 在预算内重试。SDK 不把 JSON 对象猜成原始响应字节。
- `headersFor(origin)` 只在已允许的目的上调用，宿主同名头优先。每组最多 64 项，名称最长 128、值最长 4096；拒绝 CR/LF、Host、Cookie、代理/转发等受限头。不要在每个网络回调中读盘取 Token。
- `connectWebSocket({url,onMessage?,onClose?,timeoutMs?}) → Promise<socket>`，需要注入 `openSocket`。`onMessage` 收字节副本；`socket.send(bytes,purpose)` 每条单独授权，不自动重放；`socket.close()` 幂等，迟到消息不交付。最多 8 个已开/握手中的连接。握手后回调运行在 JS 事件循环；异常不会使其他资源泄漏。接收文本帧的适配者可明确转换成 UTF-8 字节，不猜测固件事件名。
- `networkState:{isOnline,subscribe}` 可选。`onNetworkChange(fn)` 返回退订函数，仅报告变化；已知离线时普通请求立即 `EBUSY`，任务不发起新块。没有来源时不阻止已配置的请求，但不宣称在线。`net.close()` 取消待办、拒绝等待者、关闭套接字、退订并清空资源版本；可重复调用。取消不能撤销已到达对端的请求或已提交的远程块。

### Falcon：只有正式字段，没有固件 API 猜测

本地依据是 `G:/youdao/sdk/packages/types/falcon.d.ts` 第 8–16、45–52 行（框架 `miniapp-1.2.11/ui/src/@types/falcon.d.ts` 的本地副本）。实际传入经过核实的 `$falcon.jsapi.http` **对象**：`createFalconTransport(http,{redirectsDisabled:true})`。`redirectsDisabled` 是宿主对底层行为的保证，SDK 不会把它作为未经文档支持的固件参数。没有独立依据就不要设置：返回的适配器没有 HTTP 能力，不会发包。

正式调用形状为 `http.request({url,method,headers,data?,timeout?}) → {statusCode,headers,data,error?,statusText?}`；`headers` 是对象。字节或 UTF-8 字符串可用，已经自动解析、无法恢复原字节的对象返回 `ENOTSUP`。类型未声明原生 timeout 单位，默认不传；宿主有证据时显式传 `timeoutUnit:'milliseconds'|'seconds'`。SDK 的毫秒截止时间仍有效。`range:true` 也必须有底层保留 Range/206/响应头的证据；服务器每次响应仍要逐块验证。不使用另一个 Bashi `http` 模块的 `string[]` 请求头、秒级 timeout、`filename` 或全局进度，也不调用固件更新器。此后端不提供 WebSocket、幂等分块上传或网络状态监听；这些需要独立适配。

## 任务生命周期、校验和保存

`download({url,size,sha256,...})` / `upload({url,data,uploadId,purpose,...})` 同步校验参数并入队；网络/授权错误通过 `task.result` 拒绝。任务选项单位如下。

| 参数 | 默认、单位及限制 |
|---|---|
| `maxBytes` | 工厂级 1 MiB，1 字节至 16 MiB；限制单个请求体、响应体、文件、WS 消息以及一个资源版本的总字节。并非整机内存上限。 |
| `maxTasks` / `concurrency` | 分别为 8（1–64，含运行/暂停）/ 1（1–8，在途任务块）；满队列立即 `ENOSPC`，不挤走现有任务。 |
| `priority` | −100 至 100，默认 0；新高优先级任务可从下一块起优先，不抢占已发出的块。 |
| `ttlMs` / `timeoutMs` | 总生存期默认 300000 ms，1–86400000；单次适配调用默认 10000 ms，1–120000。队列、离线、授权和暂停时间均计入 TTL。 |
| `retries` | 0–3 次额外尝试，普通任务默认 0；一个任务的失败共用一个预算，不是每块重新计数。更新资源内部固定 1 次。 |
| `chunkSize` | 字节，1 至 `maxBytes`；默认整文件。`size=0` 仍校验空内容摘要，上传需要零字节回执。 |

`task.onProgress(fn)` 返回退订函数；事件 `{transferred,total}` 为已收到/确认的字节，不是内核写出比例。终验失败需要整件重下时偏移重置为 0。`pause()` 标记在当前块边界暂停，最终块完成时任务仍可成功；`resume()` 不重下已确认块；`cancel()` 立即拒绝 `result`，释放待办，忽略迟到确认。状态为 `queued/running/pausing/paused/completed/failed/cancelled`。默认不触盘、不逐事件日志。文件内容或已收分块在本进程内存，不把没有安全私有文件后端的设备宣传成不限大小或可跨进程续传。

下载必须给出**可信期望**大小和 64 个小写十六进制 SHA-256。单次完整下载要 200；分块要 206、精确 `Content-Range: bytes start-end/total` 和实际长度，不能把返回的整文件直接拼接。拒绝 3xx；只有完整文件摘要一致才交付。默认使用数据域的无 I/O `hashBytes`，可选 `sha256(bytes)` 仅供可信测试/加速后端。

上传例：`net.upload({url,data,uploadId:'backup-104',purpose:'将选中的笔记备份到我的账号',chunkSize:65536,retries:1})`。预先复制 `data`；`authorizeUpload({appId,url,kind,size,purpose})` 必须通过可见的用户选择明确返回 `true`，不要配置成恒真。不从 SDK 自动读取任何文件。`uploadChunk` 接收会话 ID、总大小、SHA-256、当前 `offset` 与块副本；接收方须按这些字段和 app/URL 去重，相同块重试返回原确认，不得再次追加。服务器每块返回下一 `offset`，最后还返回 `receipt:{path,size,sha256}`；路径只用安全相对名，不是 URL。SDK 拒绝偏移、大小、摘要及格式不一致的回执。没有该协议时 `ENOTSUP`，不退回到可能重复提交的 POST。

显式保存：在工厂设置 `downloadStore:createDataDownloadStore(appId,dataAPI)`，然后 `await net.saveDownload(task,'note.txt')`。仅接受本实例下载句柄、安全单文件名；`dataAPI` 必须是该应用自己的可写 SDK 私有卷。先入 `tmp`，再读回并校验；内置桥在 `promoteTemp` 的原子迁移中再次校验并拒绝已有 `data/note.txt`。错误尽力清理临时件；异常退出的临时件由数据域 TTL 管理。若自定义 `downloadStore`，其临时对象须不可替换，`promote()` 必须排他、原子；已进入提交阶段不能通过页面关闭撤销。没有存储时 `download` 仍可用，`saveDownload` 返回 `ENOTSUP`。

## 可信 manifest 与整包交接

1. 工厂内固定 `manifestUrl`（允许源的 HTTPS）及 `manifestPins`（最多 64 个，**随应用预置**的精确原始 UTF-8 字节的 SHA-256），或注入 `verifyManifest(rawBytes,{appId,url})`。后者须以预置信任根验证确切字节，只有严格的 `true` 放行。网络返回的“已签名”字段、单独一条 HTTPS 链路或同包给出的哈希都不是信任根。未配置时不取 manifest。
2. `await net.checkUpdate({appVersion?,sdkVersion?})`：读取固定 URL，最多 `min(maxBytes,64 KiB)`，认证后才解析 JSON。检查 `format:1`、本 `appId`、版本、资源列表和所有 URL；拒绝未知字段、重复逻辑路径或脚本指令。`resourceChanged` 是与现用资源标签是否不同；`releases.app/sdk.differs` 是与传入代码版本**精确比较**，未传为 `null`，不推断谁更新。结果是实例绑定句柄，复制、伪造、跨实例传入均无效。
3. `await net.stageUpdate(check)`：最多 128 份资源。只从允许的 HTTPS 源获取，缓存复用按 SHA-256 和大小判断，失败不改变现用版本。路径必须在 `assets/`，以小写安全段组成，后缀只允许 `txt/json/png/jpg/jpeg/webp/gif`。资源返回的是被动字节；不要交给解释器、HTML 注入器或模块加载器。代码包地址/摘要与资源必须分离。禁止相同保留版本号对应不同 manifest。没有可执行补丁入口。
4. `net.activateUpdate(version)` 显式切换私有内存资源集；`net.readAsset('assets/title.txt')` 返回副本，未命中为 `null`。`net.rollbackUpdate()` 只切回前一个活动集，一次回退后清除该槽。版本切换不写生产目录、不覆盖内置资源，不启动另一个应用；进程退出或 `close()` 后这些槽不保留。
5. `net.getInstallHandoff(check,'app'|'sdk')` 只返回 `{appId,kind,version,url,sha256,differs}` 元数据，调用者可显示给用户或转交正式安装流程。SDK **不取整包、不调用安装程序、不加载二进制、不执行第三方补丁**。正式安装方仍须自行做授权、官方签名和包校验。

示例 manifest（`sha256` 必须替换成该资源真实摘要；如下是 `abc` 的 SHA-256）：

```json
{"format":1,"appId":"reader","version":"resources-2","assets":[{"path":"assets/title.txt","url":"https://example.invalid/title.txt","size":3,"sha256":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}]}
```

## 检测、错误与本地验收

`supports(name)` 识别 `request/download/download.range/upload/saveDownload/connectWebSocket/onNetworkChange/checkUpdate/stageUpdate/activateUpdate/rollbackUpdate/readAsset/getInstallHandoff`；关闭后均为 `false`。能力检测不触盘、不发探测包，不能代替针对每次目标、返回状态、授权决定及当前资源版本的校验。

| SDKError.code | 意义 |
|---|---|
| `EINVAL` | 参数、URL 语法、manifest 结构、任务范围或版本转换不合法 |
| `ENOTSUP` | 缺少所需方法、可信能力、数据形态或协议 |
| `EACCES` | 目标源、重定向、身份、用户授权、路径或更新句柄不允许 |
| `EIO` | 适配 I/O 或响应结构异常、下载失败等；不回显底层私密错误 |
| `ECLOSED` / `ECANCELLED` | 实例或连接已关闭 / 单个任务被调用者取消 |
| `ETIMEDOUT` | 达到单次截止或任务总生存期 |
| `EBUSY` / `ENOSPC` | 已离线的即时请求、重复会话、暂存冲突或目标已存在 / 队列、资源或字节容量不足 |
| `EINTEGRITY` | manifest 认证、分块偏移、上传回执、内容大小或摘要校验失败 |

在仓库根运行 `node --test tests/network.test.mjs`。仅用 Node 自带测试工具、注入的函数传输和内存私有卷；测试没有 HTTP 服务、外部访问、设备连接、更新安装或发布步骤。严格 TS 声明在 `packages/sdk/network.d.ts`；`transfer.js`、`update.js` 是私有实现，不是独立公共入口。
