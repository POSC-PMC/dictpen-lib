# 1232RvE Stars 来源筛查

核对日期：2026-12-18。通过 GitHub Stars API 完整分页获得 15 个公开项目，当前为 1 页；逐项查看名称、说明、归属、fork 状态与许可元数据，再对直接相关项目核对 README、根目录及许可/第三方声明。这里是来源与接口边界审查，不是这些项目的全量源码审计、构建或硬件验收。

Stars 用于发现来源，不表示收藏者拥有被收藏项目的版权，也不构成 SDK 兼容证据。账号仓库列表另以匿名/认证 REST、GraphQL 和网页交叉核对；公开清单只列可公开引用的资料，不把匿名 public_repos 数字当作全部授权可见仓库数。其他私有资料的源码、配置及服务细节不进入公开 PR。

## 直接相关的五项

| 固定来源 | 核对发现 | SDK 中的处理 |
|---|---|---|
| [Erichtml/LoliAPP · f9a3dac](https://github.com/Erichtml/LoliAPP/tree/f9a3dac4169e75308ee3443cb6731b9b4d1da292) | Falcon/Vue + QuickJS bridge，多业务宿主；区分 AArch64 和 ARMv7 native、Node 18 编译、版本来源及更新契约。核对根目录及许可文件路径，未见统一许可 | 用于交叉核对显式 ABI、构建版本/哈希和运行时注入边界；沿用已验证构建器与端口，不复制未知许可的 bridge、业务 UI、分发配置或词库 |
| [ls-jl/PenChat · 2c67db0](https://github.com/ls-jl/PenChat/tree/2c67db0557d8f888cf54862bbcad438ff2bc2162) | 主要是 C++/LVGL 程序与 AMR 薄启动器，非普通 Falcon Vue 页面。自有内容 Apache-2.0，但 NOTICE 排除部分 SDK、模型、校准、字体和设备库，并明确若干授权仍待解决 | 相机/扫描/IME 等能力仍经已验证的 SDK port 显式接入；不从“同 SoC/同包格式”推断可加载，不捆绑第三方扫描或渲染依赖。未将该项目的特定设备验收写成本 SDK 验收 |
| [Haikure/PenMods · 04878a7](https://github.com/Haikure/PenMods/tree/04878a7fb64c9c0f9aa5dabe29c8906ea441e92d) | Lyrecoul/PenMods 的 fork；GPLv3，Qt/QML 系统扩展，当前主要适配 YDP02X；安装和更新依赖特定底座、成对主库/资源库及受管启动链 | 保持为独立平台来源，SDK 不部署底座、替换系统库或接管系统更新；可复用的内容校验、分阶段激活/失败回退原则映射到既有资源更新接口，不跨平台复制 320×170 布局或 native |
| [Magniswan/haasui-falcon-app · 77a8294](https://github.com/Magniswan/haasui-falcon-app/tree/77a829420698042e3e8a083e03beed3784a89740) | 原创代码/模板 MIT、说明文档 CC BY 4.0，第三方 SDK 保留自身授权；有多机型样本、兼容模板和离线包检查 | 本任务已按所加载 skill 的方法完成计划、profile、包审计、两次进出和交接；上游样本只作为来源线索，SDK 不因营销型号字符串自动补齐未知 ABI/尺寸。未更新用户的已安装 skill 或复制整套模板 |
| [1232RvE/youdao-memorize-vocabulary · a5a8af0](https://github.com/1232RvE/youdao-memorize-vocabulary/tree/a5a8af0413f407568ceea6fed1a870020b78ef8b) | 与账号公开仓库清单重复；根 MIT，外来词库和源插件另有边界 | 已在 [账号仓库融合记录](1232rve-integration.md) 覆盖，复用私有状态、视口和 scope 机制；不重复引入依赖或复制业务学习状态机 |

来源细节：LoliAPP 的 [README](https://github.com/Erichtml/LoliAPP/blob/f9a3dac4169e75308ee3443cb6731b9b4d1da292/README.md)；PenChat 的 [README](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/README.md)、[NOTICE](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/NOTICE) 和 [第三方声明](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/THIRD_PARTY_NOTICES.md)；PenMods 的 [README](https://github.com/Haikure/PenMods/blob/04878a7fb64c9c0f9aa5dabe29c8906ea441e92d/README.md)；Falcon skill 的 [授权范围](https://github.com/Magniswan/haasui-falcon-app/blob/77a829420698042e3e8a083e03beed3784a89740/LICENSE.md)。这些原文没有作为 SDK 资源整篇打包。

特别地，LoliAPP 存在同名 bridge 的源码，并不能证明它就是 PenScheduler 正式二进制的精确对应源码，不能借此补填后者尚未确认的许可/构建链。不同 native 的注册名、ABI、导出、资源和具体调用结果仍须分别验证。

## 其余十项的相关性登记

以下项目只核对公开元数据和用途，没有运行其工具、下载大体积依赖或将其代码加入 SDK。

| 项目 | 当前处理 |
|---|---|
| [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | 桌面代理/插件宿主，属于开发工具，不是词典笔 QuickJS 运行时依赖 |
| [morluto/rea](https://github.com/morluto/rea) | 逆向分析工具；SDK 不内置通用分析平台 |
| [Ikaleio/dubias](https://github.com/Ikaleio/dubias) | 模型指纹 Web/Bun 工具，与设备 ABI、存储和媒体接口无直接对应 |
| [Ebony-Vinyl/EAC-Desktop](https://github.com/Ebony-Vinyl/EAC-Desktop) | 桌面 DSH 插件生态，与 SDK 固件宿主分离 |
| [zhu1090093659/dsh-web](https://github.com/zhu1090093659/dsh-web) | DSH Web/插件生态；不由此修改本机 DSH 或增加 SDK 桌面依赖 |
| [zhongbai2333/Tomato-Novel-Downloader](https://github.com/zhongbai2333/Tomato-Novel-Downloader) | 服务专用下载业务，通用 SDK 已提供受限网络/下载/完整性接口，不嵌入平台业务协议 |
| [POf-L/Fanqie-novel-Downloader](https://github.com/POf-L/Fanqie-novel-Downloader) | 同上；元数据无根统一许可，不将公开可读当作复制授权 |
| [ying-ck/fanqienovel-downloader](https://github.com/ying-ck/fanqienovel-downloader) | Python/AGPL 下载应用；不将其运行时或业务代码搬入 SDK |
| [CLRedfield/Rosemewbot](https://github.com/CLRedfield/Rosemewbot) | Windows QQ bot 管理应用；账号、控制面和服务部署属于应用层 |
| [chatanywhere/GPT_API_free](https://github.com/chatanywhere/GPT_API_free) | API 服务接入资料；SDK 不预置第三方账户、密钥或默认模型提供商 |

Stars 的新增/删除不自动改变 SDK。后续若要接入其中某项原生能力，应单独固定源码和许可、给出明确 adapter 契约、目标固件证据与独立测试，而不是把收藏列表转成运行时依赖列表。
