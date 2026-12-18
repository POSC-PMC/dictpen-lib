# 1232RvE 公开仓库融合记录

2026-12-18 交叉核对 GitHub 匿名 REST、认证 REST/GraphQL 与仓库网页。以下是可公开引用的 3 个自有公开仓库，并不把这个数字当作账号全部授权可见仓库数；其他私有资料只在本地审查，不在公开文档中披露源码或配置。用户另要求查看 Stars，15 个公开收藏项目的筛选见 [Stars 来源记录](starred-sources.md)。

| 固定来源 | 内容与授权核对 | SDK 落点 |
|---|---|---|
| [kugou-netease-qq-music-decode · 548776c](https://github.com/1232RvE/kugou-netease-qq-music-decode/tree/548776cade8d8ace84192c944b926407fc21fdc7) | Tauri v2/Rust + React 桌面应用，根 MIT，版权 2026 1232RvE；包含 QMC/KGM/NCM 解码及格式判断 | 新增无依赖的 `sniffAudioHeader`，只检查传入字节前缀，严格区分标签、容器与播放能力。参考声明和完整 MIT 许可保留在源码及生成的 JS 中 |
| [youdao-memorize-vocabulary · a5a8af0](https://github.com/1232RvE/youdao-memorize-vocabulary/tree/a5a8af0413f407568ceea6fed1a870020b78ef8b) | Falcon/QuickJS 背单词应用，根 MIT，版权 2026 1232RvE；说明另指出词库版权属于原作者，源插件原生调度未提供源码 | 将视口、状态恢复、延迟回调清理映射到现有 core/data/page 接口，提供下述应用私有存储接入原则；词库、学习规则、UI 资产和原生调度仍属于应用层 |
| [YDPX7-2-OTA · 70c7930](https://github.com/1232RvE/YDPX7-2-OTA/tree/70c7930a18068781c75419f121e9aaf0940f9bf6) | 当前内容接口仅列 README.md；无根 LICENSE；GitHub Releases 为 0。说明目标为 X7 Pro 非长续航版 OTA，但没有可审核的 SDK 源码或适配契约 | 登记为固件资料索引。没有下载、分发或安装固件，也不据仓库名称自动选择设备 profile 或更新包 |

## 音频头识别

```ts
import { sniffAudioHeader } from 'dictpen-lib/media'

const backing = new Uint8Array([0, 102, 76, 97, 67, 0])
const signature = sniffAudioHeader(new DataView(backing.buffer, 1, 4))
// signature === 'flac'；只检查这个 DataView 的四字节窗口。
```

接受 ArrayBuffer 或任意 TypedArray/DataView，保留 byteOffset/byteLength，最多访问前 16 字节，不复制整个文件、不写入输入、不依赖 Node Buffer、DOM、Rust 或系统 native。字符串/文件名不是字节，直接报 EINVAL。

返回值是文件头线索：

| 结果 | 含义与限制 |
|---|---|
| `flac` / `ogg` | 匹配对应容器魔数；不验证全文件、解码器或硬件支持 |
| `id3` | 发现 ID3 标签前缀，不能仅凭标签断言后续音频是 MP3 |
| `mpeg-audio` | 至少四字节，检查 MPEG 版本/层、比特率索引、采样率与保留位；不将 AAC ADTS 的同步前缀误报为 MP3 |
| `wave` | 同时匹配 RIFF 与 WAVE；AVI/WEBP 等 RIFF 文件不当作 WAV |
| `iso-bmff` | 发现合法最小长度的 ftyp box 前缀，不由此猜测 M4A、AAC、ALAC 或视频 codec |
| `ncm` / `kgm` / `vpr` | 识别已知受保护容器前缀，不解密、不提取密钥、不证明格式版本可解码 |
| `unknown` | 样本不足、没有明确特征或保守检查未通过；不会根据扩展名回退成 MP3 |

参考位置为上游 `src-tauri/src/decoders/mod.rs`、`kgm.rs`、`ncm.rs`。SDK 有意将标签/容器线索与解码能力分开；QMC 系列缺少这里可独立验证的固定通用前缀，因此不能仅用 `.qmcflac` 文件名认定内容格式。该 helper 是独立模块导出，不使 createMedia 的播放器端口自动报告支持。

上游完整解码依赖 Rust、AES、标签读写、文件系统及 KGM 掩码。其 KGM 实现会展开约 82MiB 掩码；桌面构建或 DLL/EXE 不能直接视为受限 QuickJS 组件。本轮没有复制掩码、桌面运行时、原生库、封面、歌曲或完整解码器，也没有运行上游 Tauri/cargo 测试；不声称已提供完整音乐格式转换能力。

## 词汇应用经验如何接入 SDK

源码核对：[store.js](https://github.com/1232RvE/youdao-memorize-vocabulary/blob/a5a8af0413f407568ceea6fed1a870020b78ef8b/src/services/store.js)、[metrics.js](https://github.com/1232RvE/youdao-memorize-vocabulary/blob/a5a8af0413f407568ceea6fed1a870020b78ef8b/src/services/metrics.js)、[页面](https://github.com/1232RvE/youdao-memorize-vocabulary/blob/a5a8af0413f407568ceea6fed1a870020b78ef8b/src/pages/index/index.vue)。

- **存储作用域**：上游优先 global storage 并带其他后端 fallback。SDK 继续使用显式注入、应用私有 KV/卷；调用身份取当前上下文，不用前台 appid 或同名全局键实现隔离。
- **加载与迁移**：先确认键存在，再读取、解析和检查版本/schema。缺失才初始化；读盘失败、损坏 JSON、未知版本应明确报错，不能当作空档并写到另一个后端。业务迁移由应用显式实现，不把单词 progress/session 字段写进 SDK 核心。
- **交互回执**：选择项顺序、判题与业务状态由应用保持同一份稳定快照；异步完成通过 generation/scope 拒绝卸载后的迟到结果。core 的 createPageScope 提供 guard/after/dispose，Falcon 页面卸载时由应用释放自己持有的 scope。
- **视口**：页面使用当前设备元数据、vw/vh 和弹性布局。上游 936×280 fallback、具体触控矩阵、Node 16 本地构建路径与某固件截图方法均是该项目上下文，不覆盖 SDK 的显式 profile、已验证 Node 18 编译流程或其他设备未知值。
- **数据与许可**：根 MIT 不自动证明所有外来词库、SQLite、图标和源插件二进制可重新许可。本次不分发这些业务材料，也不把学习状态机作为通用系统能力。

## 验证

新增测试覆盖常见/受保护容器前缀、严格 RIFF/ADTS 拒绝路径、截断样本、ArrayBuffer/偏移 TypedArray/DataView、无隐式字符串转换及输入不变。编译输出保留完整 MIT 声明。独立设备测试增加合成二进制前缀的 QuickJS 检查；这不是实际听音或完整文件解码，设备结果与最终包哈希统一记录在 [X7p 实测记录](x7p-posc-validation.md)。
