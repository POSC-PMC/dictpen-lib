# 原厂 Falcon：原生网络与 OpenSSL

`dictpen-lib/network` 是可选传输层，不替换 `dictpen-lib/http` 的来源限制、缓存或下载策略。应用自行限定目的地址和凭据作用域。无自动落盘或证书下载。原厂专用入口静态导入 `dictpenlib_network`，跨框架项目只从该入口注入业务端口，不在公共页面直接导入。

## 在 SDK 源码工作区构建

确认目标有匹配的 QuickJS、libcurl.so.4、libcrypto.so.1.1、异步 DNS、OpenSSL 后端和可信 CA。`x7p` 仅指[实测环境](handoff-main.md)，选择 `/etc/ssl/certs/ca-certificates.crt`。目标系统库不打进 AMR。准备目标 sysroot、开发头文件、交叉编译器和 GNU make；只含 dist 的安装包不足以编译原生源码。示例在 Linux/WSL 的 SDK 根目录执行：

```sh
git submodule update --init third_party/iot_miniapp_sdk
export CROSS_CXX=aarch64-linux-gnu-g++
export CPPFLAGS="-I$CURL_INCLUDE -D_GLIBCXX_USE_CXX11_ABI=0"
export CXXFLAGS='-Os -fvisibility=hidden'
export CURL_LIB="$TARGET_LIBDIR/libcurl.so.4"
export CRYPTO_LIB="$TARGET_LIBDIR/libcrypto.so.1.1"
make -B TARGET=x7p NATIVE_ABI=aarch64-glibc2.36 QUICKJS_VERSION=20200705 QUICKJS_BIGNUM=false network
sh test/network-abi.sh dist/native/x7p/libjsapi_dictpenlib_network.so \
  "$TARGET_LIBDIR"/lib*.so* "$TARGET_LIBDIR"/ld-linux-aarch64.so.1
node node_modules/typescript/bin/tsc
```

`CURL_INCLUDE` 指包含 `curl/curl.h` 的目录；`TARGET_LIBDIR` 是离线核对用的目标库目录，含 libc、libcurl、libgcc_s、libstdc++、libquickjs、libjsapi_proxy、加载器等。只有版本化文件时将 `CURL_LIB` 改成对应路径。示例的旧字符串 ABI 是针对本机 GCC 15 与当前固件的选择，不是跨设备默认值。更换编译器、头文件、参数或库后强制 `-B`；不要从其他架构复制旧对象。符号集合核对不代替宿主加载。

消费项目显式设置 `build.nativeMode` 为 `"package"`。使用发布版 CLI 时把编译所得库和同名 `.so.json` 回执一起放在消费项目的 `<nativeRoot>/x7p/` 下，设置 `build.nativeRoot` 为项目相对目录。下方是 `build.targets` 中的单个目标示例（保留项目自己的 AppID 和版本）：

```json
{
  "framework": "falcon", "arch": "aarch64", "quickjs": "20200705",
  "bigNum": false, "nativeTarget": "x7p", "nativeAbi": "aarch64-glibc2.36",
  "extraFeatures": ["network"]
}
```

根 `features` 保留共同能力，不再重复 `network`。按[矩阵构建](multi-framework-build.md)执行 `build --all`，原厂 worker 使用 Node 18。检查 AMR 的 `libs/libjsapi_dictpenlib_network.so`、入口字节码及 manifest.cert。`make all` 仍保持原默认集合；网络模块需显式选用。

## 调用与回收

```js
import { request, createTlsSocket } from 'dictpen-lib/network'

export function fetchExample() {
  return request({ url: 'https://example.com/', timeoutMs: 10000, maxBytes: 65536 })
}

export async function readPrefix(socket) {
  await socket.connect('example.com', 443, 8000)
  await socket.write('GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n')
  return socket.read(256, 4000) // 一段原始数据，不是完整 HTTP 响应
}

export function startProbe() {
  const socket = createTlsSocket()
  return { promise: readPrefix(socket).finally(() => socket.close()), cancel: () => socket.close() }
}
```

保存返回的任务，消费 `task.promise`，页面退出时 `task.cancel()` 并处理 `ECLOSED`。请求结果为 `{status, headers, body}`，headers 保留重复键值对，body 是 ArrayBuffer；非 2xx 仍返回响应。GET 不带请求体，POST 接受字符串、ArrayBuffer 和视图；头字段可传对象或键值对数组。拒绝控制字符及自定义 Host、长度等保留头。不跟随重定向，不自动使用代理，不关闭证书或主机名校验。

默认每操作 10 秒，允许 1–120000 ms。HTTPS 默认响应上限 1 MiB，最高 8 MiB，发送体最高 8 MiB，头最多 128 项、32 KiB。长轮询按[上游网关等待时间](sources-panderqwq.md)单独留余量。TLS `connect` 传主机名而不是 URL；每次 `read` 最多 16 KiB，空缓冲表示 EOF；协议层自行限总量、总时长及分帧。单句柄不并发，失败后关闭并新建，部分写入失败不盲目重发。错误包括 `ETLS`、`EDNS`、`ECONNECT`、`ETIMEDOUT`、`ETOOBIG`、`EBUSY`，处理异常时也保留 message。

后台线程执行网络操作，JS 等待时每 25 ms 查询完成状态。每份已加载模块最多 8 个句柄，含正在回收的操作；首用创建一个休眠等待的回收线程，模块卸载时回收。取消先使业务等待失败，再异步回收在途操作；不承诺底层套接字立即断开。扩展版需重新编译并打包原生库，旧版本缺少 `startEx` 和 `crypt` 导出，不能只热更 JS。

## 流式 HTTPS 与客户端证书

```ts
import { request, createTlsSocket, type ClientIdentity } from 'dictpen-lib/network'

export function stream(url: string, consume: (b: ArrayBuffer) => Promise<void>, identity?: ClientIdentity) {
  return request({url, timeoutMs: 30000, maxBytes: 2097152, onChunk: consume,
    ...(identity ? {identity} : {})})
}

export function mutualTls(cert: string, key: string) {
  return createTlsSocket({cert, key})
}
```

`identity` 由应用在运行时传入配对的 PEM 证书链和未加密 PEM 私钥字符串，各不超过 64 KiB，不是文件路径。仅在可信目的地使用，不写入源码、配置、日志或 AMR。JS 字符串不保证可立即擦除。需要 libcurl ≥ 7.71.0、OpenSSL 后端及有效服务端信任链。TLS 1.3 下服务端拒绝客户身份可能到首读才出现。

`onChunk` 按顺序接收 `ArrayBuffer`，允许异步返回。消费者抛错或返回拒绝的 Promise 时任务失败。总超时包含消费等待；取消会使任务失败，已开始的业务回调由应用自行取消。原生等待队列有效负载上限 128 KiB，可能合并多个网络分片，不保证一块一个 UTF-8 字符、一行或一条消息。流式结果 `body` 为空，`maxBytes` 仍限制累计字节数。分块可能先于最终状态甚至失败到达，非 2xx 也有正文；先暂存或解析，验证最终状态与完整性后再提交业务结果。

## TCP、UDP 与 WebSocket

```ts
import {createTcpSocket, createUdpSocket, createWebSocket} from 'dictpen-lib/network'

export async function exchange(ip: string, port: number, message: ArrayBuffer, udp = false) {
  const socket = udp ? createUdpSocket() : createTcpSocket()
  try {
    await socket.connect(ip, port, 3000)
    await socket.write(message, 3000)
    return await socket.read(udp ? 65507 : 16384, 3000)
  } finally { socket.close() }
}

export async function oneMessage(url: string, message: string) {
  const ws = createWebSocket()
  try {
    await ws.connect(url)
    await ws.send(message)
    return await ws.receive(30000)
  } finally { await ws.close() }
}
```

TCP/UDP 是未加密客户端，仅接收数字 IPv4 或不带括号的 IPv6 地址。TCP 每次读取至多 16 KiB，零长表示 EOF。UDP 固定对端，单报文最大 65507 B，缓冲不足报 `ETOOBIG` 并丢弃该报文；零长报文不是 EOF。没有监听器和自动重连。

WebSocket 仅支持 `wss://`，使用原生 TLS 和 OpenSSL 随机掩码，处理握手、分片、ping/pong 与关闭，不协商扩展或子协议。单句柄串行读写，`receive` 时处理控制帧；`close()` 可以打断等待。消息最大 1 MiB，握手响应头最大 16 KiB；`receive` 返回字符串、ArrayBuffer 或表示正常对端关闭的 `null`。超时后需新建连接。

## 标准密码接口

```ts
import {randomBytes, digest, hmacSha256, seal, open} from 'dictpen-lib/network'

export function roundTrip(data: Uint8Array, macKey: Uint8Array) {
  const key = randomBytes(32)
  const {iv, ciphertext} = seal(key, data, 'record-v1')
  return {plain: open(key, iv, ciphertext, 'record-v1'),
    hash: digest('sha256', data), mac: hmacSha256(macKey, data)}
}
```

结果为 ArrayBuffer。`randomBytes` 为 1–1048576 字节，`digest` 可选 `sha256`、`sha384`、`sha512`。`seal` 使用 32 字节 AES-256-GCM 密钥，每次随机生成 12 字节 IV，密文尾附 16 字节标签；保存 IV 和密文，确保同一密钥不复用 IV。`open` 认证失败抛错，不交付明文。示例临时密钥只用于往返测试。上述调用同步执行，单份明文上限 1 MiB，不在渲染热路径循环调用。只绑定指定标准库接口，不是完整 OpenSSL SDK。SHA-1 仅供 RFC 6455 握手校验使用。
