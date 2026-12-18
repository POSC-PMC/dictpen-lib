# POSC-PMC 内容融合与 OpenFalcon 接入

本次在 dictpen-lib 的通用领域接口上增加 `dictpen-lib/openfalcon`。该入口将 OpenFalcon 的存储协议转换为现有 core KV 与 data 私有逻辑卷协议，并提供真实运行时元数据和能力声明查询。应用继续使用原有 core、storage、http、media 接口，不必复制另一个 SDK 的全局发现逻辑。

用户追加的第七个融合来源为 [VFearIE/PenScheduler](penscheduler-integration.md)，其性能证据区分方法落实为 benchmark 的 `summarizeFrameSamples`。它属于组织六仓库之外的补充来源，固定到 `38a055dc230a7cdc6cc5a5c7f70054f2d0cf65fc`，许可和具体处理见专项说明。

后续补充的 [1232RvE 公开来源](1232rve-integration.md) 与 [15 项 Stars 筛查](starred-sources.md) 采用同样的逐项审查方式。音频签名前缀适配落实到 media 的 `sniffAudioHeader`；平台业务代码、资源和未经明确授权的依赖分别登记边界，没有把仓库列表直接变成 SDK 依赖。

## 六仓库范围与来源

2026-12-18 通过 GitHub 组织公开仓库列表枚举到以下 6 个仓库，包含 fork；不代表有权限读取私有仓库。研究均固定到以下修订，后续更新应重新核对实现。

| 上游固定修订 | 在当前 SDK 中的处理 | 许可与边界 |
|---|---|---|
| [DictionaryPen-Notes · 1e4dbeb](https://github.com/POSC-PMC/DictionaryPen-Notes/tree/1e4dbeb705cd9ffc4c532c2302447e01426b2332) | 将证据分级、ABI/逻辑视口分离、缺失接口保守处理用于兼容入口设计；原厂页面与输入接口保持既有行为 | 核对修订未见根统一 LICENSE；仅链接和独立整理必要事实，不分发原笔记、附表、固件或设备标识 |
| [dictpen-lib · cdca914](https://github.com/POSC-PMC/dictpen-lib/tree/cdca914edfbf090b45aa7d24cbf2f18dd17313c8) | 当前工作区就是此仓库的开发分支；沿用领域划分、CLI、目标构建与私有卷，新增适配入口 | 远端根 LICENSE 为 LGPLv3，本地 package 元数据仍为 ISC；本次保留现有许可状态并记录差异，未将远端代码按 ISC 复制进来；发布前需维护者统一许可来源 |
| [OpenPenOS · 64e9aa2](https://github.com/POSC-PMC/OpenPenOS/tree/64e9aa277f212e877526cacc5cd522d837dfb4b4) | 作为独立 OS/宿主背景；通过 OpenFalcon 的运行时信息观察当前环境，不新增自动选型或安装逻辑 | 未见根统一 LICENSE，子组件单独授权；不分发系统镜像、引导组件、驱动或服务部署脚本 |
| [OpenFalcon · 193670e](https://github.com/POSC-PMC/OpenFalcon/tree/193670e4aafccf87b07d1e92cf40ecf1595a3f84) | 核对原生存储注册、实际参数返回、逻辑尺寸和能力声明；据此独立实现适配层 | 根 MIT，原作者 OpenPenOS Contributors；本次未复制运行时源码或库，不将 clean-room ABI 声明当作所有原厂二进制兼容证明 |
| [OpenFalcon-SDK · b6b0ad5](https://github.com/POSC-PMC/OpenFalcon-SDK/tree/b6b0ad5685118c0dea333ae84838b1dfd78d01ea) | 参考模块化、运行时查询与 KV 用法，新增显式注入入口；保留已有 SDK 错误语义、来源约束和生命周期接口 | 根 MIT，OpenPenOS / POSC-PMC Contributors；未复制 UI、编译器、模拟器或打包二进制 |
| [piliplus-openfalcon · 304521b](https://github.com/POSC-PMC/piliplus-openfalcon/tree/304521bc365c4966c3e13cc3fb2de5f9697e6e27) | 将 Flutter/媒体旁引擎作为应用专用集成边界；通用媒体仍走显式端口，资源释放、实际画面与听音分别验收 | 根 GPLv3，子目录另有 MIT 原生依赖；不复制业务代码、账号/网络逻辑或资产进入通用 SDK |

远端 dictpen-lib 另有 `buffer`、`querystring` 依赖再导出及原生 `os` 模块。前两者需要引入各自依赖、检查打包器与 QuickJS 兼容，后者需要独立 native ABI 验证；本次没有把这些入口或其依赖静默加入当前发布包。现有二进制处理保持 `Uint8Array`/`ArrayBuffer`；新增适配层无新增依赖。这里的融合是逐仓审查后整合适用契约与经验，不是合并全部 Git 历史或提供所有上游功能。

## 使用兼容入口

```ts
import { createOpenFalconSDK } from 'dictpen-lib/openfalcon'
import type { OpenFalconModules } from 'dictpen-lib/openfalcon'

// 由应用引导层提供已确认属于当前应用上下文的模块。
// 不在通用 SDK 内查找 require、修改全局或静态导入可选 native。
export function attachOpenFalcon(modules: OpenFalconModules) {
  return createOpenFalconSDK(modules)
}

// 应用中：
// const sdk = attachOpenFalcon({ runtime: openfalconModule, storage: storageModule })
// const info = sdk.device.info()
// sdk.kv.stage('theme', 'dark')
// await sdk.kv.flush()
// await sdk.data.writeFile('preferences.json', '{"theme":"dark"}')
```

`configure --features openfalcon` 和 `generate` 把该功能视为纯 JavaScript，不要求 `.so`。SDK 原有 `build` 同样接受该功能。它依然使用现有 aiot-vue-cli 构建路径；**没有新增 OpenFalcon v5 编译器或另一套打包目标**。应用的字节码、native ABI 和固件后端仍须由目标 profile 决定。

`runtime` 可注入实际 `openfalcon` 模块的 `getRuntimeInfo()`、`getCapabilities()`。`storage` 对应当前运行时导出的 `getItem(key)`、`setItem(key, value)`、`keysSync()`，不要误传原厂对象参数 storage bridge。SDK 只接收实际核对过的这些方法，不尝试一串猜测别名。读接口返回 `string | null`；setItem 同步返回 undefined；keysSync 返回字符串数组。保留原模块 receiver。

| SDK 接口 | 行为 |
|---|---|
| `device.info()` | 每次读取运行时逻辑宽高、型号、版本及 API 等级；未知字段为 null，无默认机型或屏幕尺寸 |
| `runtime.info()` | 返回限量标准字段的新对象；未提供查询方法时为 null，错误回复报 EINTEGRITY |
| `runtime.capabilities()` | 返回去重后的新数组；未提供方法时为 null，明确空清单为 `[]` |
| `runtime.declares(name)` | true/false 是宿主自报声明；缺少清单时为 null，不能作为硬件调用成功证据 |
| `supports(name)` | 只按 SDK 领域方法和已注入模块回答，不把宿主 `camera` 等字符串映射为 SDK 能力 |
| `kv.readOptional()` / `stage()` / `flush()` | 缺失键保留 null，空字符串保留空值；stage 不写盘，flush 显式提交 |
| `data.*` | 复用应用私有逻辑卷、路径校验、配额和并发锁；不会直接访问 OpenFalcon 虚拟 URI 或物理文件系统 |
| `createOpenFalconStorage(module)` | 可单独取得相同协议的 adapter；同一模块对象复用 adapter，使多个 data 实例共享串行锁 |

构造 SDK 和查询 `supports()` 不调用 native。缺少存储方法就不暴露相应方法；非法回复与已知 SDK 错误保留准确错误码，未知宿主异常统一为 EIO，不透出底层细节。接口针对同步模块，不接受 Promise 形式的运行时信息或 KV 返回值。NUL 文本在交给原生字符串 setter 前拒绝；文件二进制仍通过现有卷编码保存，可包含零字节。

## 源码核对后的差异

1. **存储协议与持久化**：OpenFalcon 原生 `getStorage()` 的缺失值可能是空字符串，不能满足 core 对 null/空值的区分；因此使用 `getItem()`。`setItem()` 不返回持久化状态，adapter 在写后读回检查当前值，发现无写入或截断报错。上游 DomBridge 会约 300ms 后安排文件写入，文件打开/rename 的失败不返回 JS；读回成功不等于已可靠落盘，`kv.flush()` 的含义仅为本次后端提交已被当前上下文观察到。跨页面/上下文一致性、退出后重启、磁盘故障需真机验证。相同模块对象的串行锁只覆盖当前 JS 环境，不解决多个进程或多个独立 DomBridge 写同一存储文件的问题。
2. **HTTP 重定向**：当前 OpenFalcon libcurl 路径设置 FOLLOWLOCATION=1，不能保证 SDK 精确来源策略。新入口不自动绑定 HTTP；需要提供真正拒绝重定向的 `network.transport`，不能仅把普通 OpenFalcon http 传给 `createFalconTransport` 并声称已禁用跳转。SDK 请求超时/取消只有在所注入 transport 正确实现时才能终止底层 I/O；既有逻辑超时会拦截迟到业务结果。
3. **输入法与媒体**：OpenFalcon-SDK 的 openIme、mpv/Flutter 桥与当前原厂 signal/UUID 契约不同。新入口不自动传入原厂 Falcon 对象冒充 OpenFalcon IME；`media` 只接受调用者已验证的现有端口配置，授权、generation、关闭与销毁继续由 media 层处理。后续增加原生 IME 适配时应单独实现完整完成/取消/迟到结果契约。
4. **构建和布局**：上游 Vite 编译器含 QuickJS v5 输出和旧 v1 eval stub；v1 字节头、BigNum tag 布局与本地配置不能仅凭版本号认定等价。保留当前显式目标构建。上游 Strip UI/Flutter 模板不随 SDK 搬入；页面使用弹性布局和 vw/vh，逻辑视口与物理触控变换分开确认。
5. **固件经验**：Notes 中 Y02、X3s、S7P 和 A6P 是不同设备/任务的证据。AArch64/glibc 与 ARMv7/uClibc 分开处理；接口注册、离线反射、字节码读取、模块求值、可见画面和实际调用分别验收。不通过宿主返回的 boardId 自动加载原生二进制。

## 可复核的上游位置

- [OpenFalcon storage 实现与注册](https://github.com/POSC-PMC/OpenFalcon/blob/193670e4aafccf87b07d1e92cf40ecf1595a3f84/src/jsapi/system_jsapis.cpp#L4317)：getItem/setItem/keysSync 在约 4435–4478 行，运行时信息在 7370 行，HTTP libcurl 选项在 2101 和 2269 行。
- [DomBridge KV 实现](https://github.com/POSC-PMC/OpenFalcon/blob/193670e4aafccf87b07d1e92cf40ecf1595a3f84/src/dom/dom_bindings.cpp#L2031)：延迟 flush、内存 map、存储文件加载；数据目录绑定在 2311 行。
- [OpenFalcon-SDK KV](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/kv.ts) 与 [runtime](https://github.com/POSC-PMC/OpenFalcon-SDK/blob/b6b0ad5685118c0dea333ae84838b1dfd78d01ea/packages/sdk/src/runtime.ts)：作为调用线索，对其中缺省 profile 不作跨设备继承。
- [Notes 固件接口证据](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/chezixiang/rk3562-app/firmware-js-reference.md) 与 [S7P 观察边界](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/chezixiang/s7p/field-observations.md)：来源作者 chezixiang；[A6P 差异](https://github.com/POSC-PMC/DictionaryPen-Notes/blob/1e4dbeb705cd9ffc4c532c2302447e01426b2332/ptrfufu/a6p/A6P机型差异与维护指南.md) 来源作者 ptrfufu。
- [PiliPlus 移植边界与许可](https://github.com/POSC-PMC/piliplus-openfalcon/blob/304521bc365c4966c3e13cc3fb2de5f9697e6e27/PEN_PORT.md) 与 [OpenPenOS 分层](https://github.com/POSC-PMC/OpenPenOS/blob/64e9aa277f212e877526cacc5cd522d837dfb4b4/README.md)：上游项目描述不替代本次设备验证。

## 下一台设备的验收记录

记录 SKU/固件和宿主库哈希、ELF 架构/浮点 ABI/libc、QuickJS 日期/配置、模块导出、逻辑视口及触控校准来源。随后分别记录源码契约、打包、安装启动、模块实际返回、可见画面、物理点击及实际听音。至少两次进入/退出，验证资源关闭和存储重载；设备序列号、凭据、固件和全量原始日志不入库。

后续已使用本地 X7p 完成最终 0.1.3 包的两次进入/退出，均 14/14 通过，记录了真实原厂存储及定时统计；OpenFalcon native 仍未验。范围、哈希、截图和清理见 [X7p 实测记录](x7p-posc-validation.md)。
