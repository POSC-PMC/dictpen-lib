# ls-jl：多目标发布与依赖来源复核

2026-12-22（上海时间）。**29 仓含 12 个 fork，仓名、默认分支和完整提交均未变。最值得补的是整批发布校验，不是新增框架。** 上次未核对 Release，本页给出当前快照，不推断历史发布变化。

用 `gh api` 分页读取[公开 owner 列表](https://api.github.com/users/ls-jl/repos?type=owner&per_page=100)、逐仓分支和 Release，对照[逐仓修订与许可](sources-lsjl-community.md#完整仓库清单)及[树与文件台账](recheck-lsjl.md)。从同提交完整路径、模式及对象 ID 逐层重算 Git 树，29 个根树均与远端相符：1,515,986 个 blob、216,493 个目录、263 个 gitlink，共 **1,732,742 项**。15 仓旧范围的 8,871 条文件记录均对齐，重验并自动扫描 6,148 份正文和 2,001 份第三方或生成文本；722 项资产或二进制不作正文。其余 14 仓复核 17 份样本。另核 27 份定向文本，22 份在旧逐文件表外（Y02、WPE 各 9，AliOS 4），不把自动扫描当人工通读。

## 公开发布：3 仓 4 条，34 个附件

其余 26 仓无公开 Release。以下为标签解引用后的提交，不以 `target_commitish` 或推送时间代替。

| 发布 | 提交 / 附件 | 判读 |
|---|---|---|
| [PenChat 开发包](https://github.com/ls-jl/PenChat/releases/tag/dev-amr-0.3.6-08b2c10bae81) | `08b2c10bae81` / 4 | 预发布。`SOURCE_COMMIT` 和标签一致，版本 0.3.6；RK3562、CV1826-S 两个 AMR 与提交文件的清单摘要均匹配 API。非 HEAD 的 0.4.1。 |
| [PenChat RKNN](https://github.com/ls-jl/PenChat/releases/tag/sdk-rknn-runtime-v1.6.0) | `4d5ada6518ef` / 1 | 发布时间较晚的预发布是 AArch64 依赖，不是新版应用。 |
| [Y02 依赖](https://github.com/ls-jl/y02-definitely-stock/releases/tag/sdk-dependencies-20261121) | `caa03f903a91` / 24 | 预发布。22 个分卷的名称、ID、字节数、摘要与清单一致，另有两个索引文件。 |
| [bes2600-txfix](https://github.com/ls-jl/bes2600-txfix/releases/tag/v0.3.5-txfix2) | `4fba44758832` / 5 | 唯一非预发布；清单 4 个摘要匹配 API，仅作板级资料。 |

**Y02 有两棵用途不同的树。** 从标签树 `0036a13e…` 扣除[导入前](https://github.com/ls-jl/y02-definitely-stock/tree/4c856d7cdc119959b0a81033c74686cfd68457ae)的 38 项和[末次新增](https://github.com/ls-jl/y02-definitely-stock/commit/caa03f903a917d33a9ff03215d0a0968dd4d67c3)的 4 项，余 804,253 个源码项。加上 243,127 个依赖索引项和原始 `.gitignore`，按路径、模式及 blob ID 重建 1,047,381 项，精确得到[原始快照](https://github.com/ls-jl/y02-definitely-stock/blob/caa03f903a917d33a9ff03215d0a0968dd4d67c3/tools/porting/assets/source.json#L4-L10) `8ebc2d72225ea10e0363f826e7d32d64dd3b6420`。发布清单和压缩索引与仓内对象相符；未下载分卷或应用包，未验证载荷字节。

## 补查结果与矩阵验收建议

1. **按本轮目标集合发布。** [现有回执](../cli/build.ts#L460-L483)已区分输入摘要、源码状态和包摘要。参考 [PenChat 发包脚本](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/scripts/publish-dev-amr.sh#L56-L65)，发布时逐一核对预期目标、框架、AppID、版本和包摘要；附件名带目标 ID，防同名覆盖。少一个目标、重复目标、混入上次成功包或依赖包均应阻断整批发布，不影响单目标调试。
2. **单独锁依赖与补丁。** 旧第三方排除层内，[PenChat 的 JPEG 头文件](https://github.com/ls-jl/PenChat/blob/2c67db0557d8f888cf54862bbcad438ff2bc2162/native/camera/third_party/stb/stb_image_write.h#L1253-L1259)明确标注项目调整；[Pb](https://github.com/ls-jl/Pb/blob/0d19a0046137bdce481395981b450c2b3ca9f6d5/chromium/sources.json#L2-L11)锁的是 `d3091a19…`，非同账号 Chromium 的 `f087a634…`。依赖锁、补丁及工具链摘要应独立于 `inputsSha256`。借鉴[三板差异白名单](https://github.com/ls-jl/rk3562-dictpen-kernel/blob/f22a33c547212b2561761e49de1eea77350f6129/dictpen/check_board_dt.py#L47-L61)，测试只有声明过的目标差异进入暂存区。
3. **按宿主裁剪。** WPE 旧补丁映射外有 [Rockchip 视频实现](https://github.com/ls-jl/WPE4YDPv2-webkit/blob/ebf5be6b695c41247cfe6ef850baae30df0222f6/Source/WebCore/platform/gstreamer/GStreamerHolePunchQuirkRockchip.cpp#L281-L292)，既进[源清单](https://github.com/ls-jl/WPE4YDPv2-webkit/blob/ebf5be6b695c41247cfe6ef850baae30df0222f6/Source/WebCore/platform/SourcesGStreamer.txt#L108)又有[运行选择器](https://github.com/ls-jl/WPE4YDPv2-webkit/blob/ebf5be6b695c41247cfe6ef850baae30df0222f6/Source/WebCore/platform/gstreamer/GStreamerQuirks.cpp#L163-L164)。只借鉴“编入、选中、资源可用”分层验证。Falcon 按目标检查包内 ELF 和依赖，OpenFalcon 保持纯 JS，二者共享业务而非 native 导入。

仍缺 WPE 纯净 `db028f9` 基线、镜像全部定制差异和第三方逐文件许可结论。未展开 gitlink、运行上游脚本、构建或接触设备；以上为静态证据及待执行验收项。
