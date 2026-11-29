# 应用私有数据：`createData` 与 `hashBytes`

**这是基于当前应用 `storage` 的小文件卷，不是设备的 POSIX 文件系统。** `notes/a.txt` 只在卷内有意义；不可把它交给设备播放器、安装器或原生 `fs`。不配置后端时不会回退到 Node、内存假盘或公共目录。单独导出的 `hashBytes` 无需配置宿主。

```js
import storage from 'storage'                  // Falcon 系统模块，不是 Node 内置模块
import { createPenSDK } from '@dictpen/sdk'
import { createData } from '@dictpen/sdk/data.js'

const data = createData({ host: { storage } }) // 创建和 supports() 不触盘
const sdk = createPenSDK({ modules: { data } })
if (sdk.supports('data.writeFile')) {
  await data.mkdir('notes', { recursive: true })
  await data.writeFile('notes/one.txt', '词条')
  await data.appendFile('notes/one.txt', '\n释义')
  const text = await data.readFile('notes/one.txt', 'utf8')
}
```

## 后端、安全范围与证据

| 工作簿 | 实现及证据边界 |
|---|---|
| A6、A17、A18、A19 | 官方 `new_SDK/jsapi/system/file_crypto/storage-kv.md` 记录应用私有 `getStorageKeys/getStorage/setStorage`，`sdk/packages/types/system.d.ts` 声明了对应签名。SDK 在单个固定键中保存文件内容、目录和元数据，只读取这个键的值。为辨别“未创建”和读取失败，会查询本应用的键名列表，但不读取其他键的值，也不调用 `clearStorage`。|
| A6 的物理 `fs` | `new_SDK/jsapi/system/file_crypto/fs.md` 确认 `readdir/stat/exists/readFile/mkdir/rm`，`Pen-qq/src/core/history.js` 有对应调用。文档虽描述应用 data 目录，却也给出绝对路径示例；未证明逐级拒绝符号链接、排他创建及安全重命名。因此不调用该路径后端，也不接受一个裸 `fs` 作为替代。卷只有普通文件和目录，没有 symlink、硬链接或特殊文件类型。|
| A8 | `new_SDK/jsapi/system/file_crypto/sqlite.md` 和 `Pen-qq/src/core/history.js` 确认 `sqlite3.Database`、`open/exec/prepare/close`、`bind/run/all/finalize`。**这不证明任意固件上的 `:memory:` 或物理库路径安全**；注入条件见下文。|
| A19、A27、A28 | 固件 `crypto.Hash('md5').hashFile(path)` 仅证明 MD5 路径接口。SDK 对卷内原始字节实现 MD5 和 SHA-256，不把路径交给该接口。校验、迁移和有限重取都不加载、安装或执行文件。|
| A20、A21、A44 | SDK 管理临时条目、到期回收、逻辑限额与阈值通知。真实磁盘样本/事件只来自单独配置并验证过的机型适配器；未获得这些接口的 X7P 真机证据。|

所有路径都是相对路径，`.` 是卷根，`tmp` 是保留目录。路径最长 240 个 JS 字符单元、每段最多 80；拒绝空段、`.`/`..` 段、绝对/盘符/UNC/URI 路径、反斜杠、百分号、控制字符及末尾空格或点。不解析、不拼接物理路径。它不是隔离同应用恶意代码的沙箱：同一进程有权限直接改宿主 KV 的代码本身属于信任边界。损坏、未知版本或包含链接类型的卷不会被当成空卷覆盖。

## 文件与目录

除 `supports`、`watchLowSpace`、`hashBytes` 外，接口返回 Promise。不存在的文件或父目录返回 `EIO`（统一枚举没有 `ENOENT`），需要区分时先用 `exists`；不能把 `exists` 当排他锁。

| 方法 | 行为与限制 |
|---|---|
| `writeFile(path, data, {flag?})`、`appendFile(path, data)` | 接受 UTF-8 字符串、`Uint8Array` 或 `ArrayBuffer`。`w` 创建/覆盖，`a` 创建/追加，`wx` 只在不存在时创建，冲突 `EBUSY`。不隐式创建父目录。|
| `readFile(path[, 'utf8'])`、`exists(path)` | 默认返回独立的 `Uint8Array`；指定 `utf8` 严格解码，非法字节 `EINVAL`。`exists` 返回布尔值，不吞损坏卷或后端错误。|
| `mkdir(path, {recursive?})`、`readdir(path='.', {recursive?})` | 递归建目录可重入。列表为相对于该目录的名称、按 JS 字符串排序；递归列出目录及后代。|
| `stat(path)` | 返回 `{path,type,size,mtimeMs}`：逻辑路径、`file` 或 `directory`、文件字节数（目录为 0）、毫秒时间戳。虚拟根和保留目录 `tmp` 的时间戳固定为 0。|
| `rename(from,to)`、`rm(path,{recursive?,force?})` | 文件或整棵目录改名，不覆盖已有目标，不移入自身后代。非空目录删除需显式 `recursive:true`；`force` 仅忽略不存在。不能删除根或 `tmp`。|
| `checksum(path, algorithm='sha256')`、`verify(path,{algorithm,digest})` | `md5` / `sha256`，输出小写十六进制。预期摘要允许大小写；格式无效为 `EINVAL`，不匹配为 `EINTEGRITY`，匹配返回 `true`。|
| `hashBytes(bytes, algorithm='sha256')` | 独立具名导出，无 I/O、无 Node/WebCrypto 依赖；接受至多 16 MiB 的 `Uint8Array` 或 `ArrayBuffer`，尊重视图偏移。同步计算，不宜在触摸、滚动等热路径上对大块数据反复调用。|

每次显式文件操作查询应用 KV；改动后的卷在内存校验完成后只提交一个键，成功须宿主 `setStorage` 返回 `0`。没有后台轮询、隐式持久化、`fsync` 或断电保证。一个 JS 运行时内，使用**同一 `storage` 对象**的实例共享串行队列；不同运行时/进程没有比较交换保障，应由应用指定唯一写入方，不能并发编辑同一个卷。适合低频小文件，不适合媒体流或大型 AMR。文件内容采用十六进制持久化，加上索引/元数据，实际占用大于内容字节数。默认总内容限额 256 KiB，可传 `quotaBytes:1..1048576`，最多 512 个条目（不含两个人工根目录）；宿主单键上限可能更低。

## 临时文件、校验后迁移与重取

`createTempFile(data='',{ttlMs?})` 创建不会碰撞的受管理名称，默认有效期 1 小时。支持向该路径继续追加或覆盖；不得在 `tmp` 下自选名称创建条目。`purgeExpired()` 只删除到期临时条目，`cleanupSession()` 只回收本 `createData` 实例创建且尚存在的临时条目，均返回删除数量。回收是**显式操作**；进程重启时可调用 `purgeExpired()`。使用 `now` 注入时钟做测试，单位毫秒；设备时钟回拨可能推迟过期回收。

`promoteTemp(tmpPath,destination,expected)` 在同一串行操作中校验原始字节、检查有效期并迁移；摘要不符时保留临时文件，目标不变。不能通过普通 `rename` 绕过这一步。目标父目录要先存在，已有目标返回 `EBUSY`。

```js
await data.mkdir('packages', { recursive: true })
// expectedSha256 来自独立可信的清单；fetchPackage 由调用方提供。
await data.saveVerified('packages/demo.amr',
  { algorithm: 'sha256', digest: expectedSha256 },
  attempt => fetchPackage(attempt), { retries: 1 })
```

`saveVerified` 每次显式向 `source(attempt)` 要一份内容，`attempt` 从 1 开始。数据先存 tmp，校验不符再删除坏副本并重取；默认额外 1 次，最多 2 次。容量不足、数据卷损坏、宿主错误、目标冲突和源错误均不触发重取。失败清理本身若被宿主拒绝会报告该错误；可在后续回收临时文件。模块从不自行联网。摘要用于完整性校验，不等于身份认证；MD5 不适合防对抗性篡改，应优先使用受信来源的 SHA-256。

## 容量与低空间通知

- `await capacity('volume')`（默认）只报告 `{scope:'volume', totalBytes, availableBytes}`；含普通/临时文件的内容字节，不含元数据与系统占用。写入前核对内容限额与条目数，超额返回 `ENOSPC`。
- `watchLowSpace(thresholdBytes, listener[, 'volume'])` 返回幂等的取消函数，不启动计时器。每次该实例显式 `capacity()` 或卷写入成功时采样；首次 `availableBytes <= thresholdBytes` 通知一次，高于阈值后可再次通知。不会因别的应用或进程占用磁盘而通知。订阅后需要初始状态时主动调用 `capacity()`。
- `capacity('disk')` 要求受信 `host.disk.capacity()`；`watchLowSpace(n,fn,'disk')` 要求独立的 `host.disk.subscribe(fn)`，并返回取消函数。两种能力分别用 `supports('diskCapacity')`、`supports('watchDiskLowSpace')` 探测。不支持时 `ENOTSUP`，不以卷配额冒充磁盘。宿主须返回本应用所在文件系统可用的非负整数字节，`availableBytes <= totalBytes`。事件监听不做后台轮询，忽略畸形推送；主动查询遇畸形返回 `EIO`。
- 配有真实查询适配器时，新增及等长覆盖等操作提交前还保守检查能否容纳整个新快照；删除条目或缩短内容时允许尝试回收。这不能预留系统空间。即使预检通过，最终仍以宿主提交结果为准。

## SQLite：参数化 CRUD，不接受任意 SQL

`openDatabase()` 默认 `':memory:'`，须同时注入官方 `sqlite3` 模块和 `host.sqliteMemory:true`。这个开关是**机型适配者对特殊路径语义的确认**，不要为让探测返回 true 而设置。内存库关闭即丢失。命名库 `openDatabase('notes')` 只接受逻辑标识符，须注入可信 `host.openPrivateDatabase(name)` 返回已打开的数据库。它是 SDK 宿主契约，**不是已发现的固件方法**。该适配器必须取得专用库的可信身份，在打开/重开、辅助 journal/WAL、临时文件及并发操作中保持应用私有边界，不接受外来 schema、触发器、符号/硬链接或可被替换的父目录。仅拼接路径或先 `stat` 再 `open` 不满足要求。缺少这些保证时不要注册 opener。

```js
// 已按机型验证并配置内存库时
if (data.supports('openMemoryDatabase')) {
  const db = await data.openDatabase()
  try {
    await db.createTable('notes', { id: 'INTEGER', body: 'TEXT' })
    await db.insert('notes', { id: 1, body: '词条' })
    const rows = await db.select('notes', { where: { id: 1 }, limit: 20 })
    await db.update('notes', { body: '新释义' }, { id: 1 })
    await db.remove('notes', { id: 1 })
  } finally { await db.close() }
}
```

表/列/库名必须以 ASCII 字母开头，只含字母、数字、下划线，最长 48。表加 SDK 前缀；列类型仅 `TEXT/INTEGER/REAL`。键值对象最多 32 项，值只接受 `null`、有限数值或长度 ≤ 65536 的字符串。`where` 为逐列相等、各项 AND，支持匹配 NULL；更新/删除拒绝空条件。查询默认最多 100 行，可配置 `0..1000`。没有 `exec/ATTACH/PRAGMA` 公共入口，不开放用户 SQL、数据库文件导入、链接、扩展加载或任意文件名。SDK 只使用固定内部初始化语句和生成的参数化 SQL；每一条用户数据操作都串行并等待语句 `finalize()`。`close()` 等待之前已排队的操作；关闭后返回 `ECLOSED`。

`supports('openDatabase')` 表示至少一种数据库模式已配置；精确探测使用 `openMemoryDatabase` / `openPrivateDatabase`。其他卷能力以方法名探测，如 `readFile` 或 `saveVerified`。探测表示满足适配契约，不代表某固件已通过真机验收。使用 `SDKError.code` 分支：`EINVAL` 参数/类型无效，`EACCES` 边界拒绝，`ENOTSUP` 能力缺失，`EBUSY` 目标冲突/非空目录，`ENOSPC` 超限，`EINTEGRITY` 摘要/卷格式损坏，`ECLOSED` 关闭或到期，`EIO` 后端失败。受信宿主明确给出的其他统一错误码会保留，不透出宿主原始路径或异常正文。

## 验证

`node --test tests/data.test.mjs` 验证文件/目录、串行性、损坏卷、已知算法、临时回收、低容量边界和 SQLite 生命周期。测试中的 `node:crypto` 只作摘要预言机，`node:sqlite` 只在主机内存库执行生成的 SQL，二者均不进入设备模块。存在 TypeScript 编译器时会同时进行无输出的严格类型契约测试；可以用 `SDK_TEST_TYPESCRIPT` 指定已有本地编译器模块。主机测试不证明目标固件的 KV 限额、物理容量或 SQLite 特殊路径语义。
