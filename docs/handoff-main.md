# 主线集成交接 · 2026-12-22

## 基线、计划与审查

以 `main` 的模块化构建、宿主 API 及原生回执为基线，先审查和修复 [#9](https://github.com/POSC-PMC/dictpen-lib/pull/9) 和 [#10](https://github.com/POSC-PMC/dictpen-lib/pull/10)，再在 `2b6c1cc` 上移植同源矩阵、运行时和网络模块。保留原有 `os`、`buffer`、`querystring`、测量布局与存储适配。只发布源码、手写示例、测试和技术资料，不发布本地设备快照、工具链、密钥或构建结果。

- #9：完整尺寸证据才报告支持；其他设备的认证状态不干扰已选择设备；截图使用私有临时目录并检查失败回执。
- #10：拒绝含冲突身份的清单与回执，核实目录和索引类型，只清理自己成功认领的传输目录。首次安装仍要求单写者，不提供升级或卸载。
- 两个功能都标记为 `hostOnly`，在 Node 端使用；设备配置和构建排除它们。原生模块仍要求 `build.nativeMode="package"`、显式 ABI 与目标回执，不在应用构建过程中下载或编译原生依赖。

## 构建和兼容性

见[同源七目标示例](../examples/multi-framework/README.md)、[矩阵构建](multi-framework-build.md)、[原生网络](native-network.md)及[社区证据索引](community-fusion.md)。同一批声明输入计算 `inputsSha256`；不同目标独立选择 AppID、JS 入口、功能和 ABI。锁定工具链的 Git 工作树检查不代替依赖审计。

使用 Node 24、旧编译器子进程 Node 18，分别测试已有本地 resolver 修订的旧 Falcon 1.0.32、固定 GitHub 版 Falcon `16f6c34`、OpenFalcon SDK `b6b0ad5`。同号编译器的调用契约不同，旧版兼容应用别名但不允许替换要求精确匹配的设备入口。构建别名仅用于编译，不写入分发包的应用元数据。

两份独立输入各出七包：一份只用共享页面，另一份实际调用 `core` 与 `storage`。另构建一份原厂原生网络测试包，共 15 个离线 AMR。各批共享输入摘要一致，逐包检查归档、身份、版本、SHA-256、业务入口和临时路径；导入组检查工厂实现和 A6P 特有入口，网络包核对嵌入库与回执对应的原库逐字节一致。未将应用包作为库源码提交。

## 网络与运行时

当前原厂样本为 AArch64、glibc 2.36、QuickJS 20200705（无 BigNum）、libcurl 7.79.1、OpenSSL 1.1.1l。集成树通过固定 SDK 子模块头文件构建 C++17 网络库并检查目标符号。主机回环覆盖 TCP/UDP、HTTPS、TLS、mTLS、实时响应、取消、上限和认证失败；密码接口用标准向量和负例核对。WSS 为注入 TLS 端口的帧级测试。页面退出、输入法、UTF-8 分片、SSE 与媒体身份分别有回归用例。

先前单机样本已验证原厂流式 HTTPS、TLS 和常用密码接口。主线合并本身没有操作设备，不据此扩大到其他固件、OpenFalcon native、长时间稳定性或屏幕呈现。已有 GPU 离屏成功记录与宿主 UI 加速不是一回事；本次不携带外部驱动和二进制。

## 复验与回滚

在干净工作树安装锁定依赖，设置 `PENSDK_NODE18`，执行 `pnpm typecheck`、`pnpm test`。主机原生验证另需 Linux、C++17 编译器、OpenSSL 与 libcurl 开发包：运行 `sh test/network-plain.sh`、`python3 -B test/network-host.py`、`python3 -B test/network-stream.py`、`python3 -B test/network-tls.py`，并将 `test/network-crypto.cpp` 与 `features/network/native/crypto.cpp` 链接 `-lcrypto` 在忽略目录验证。设备编译按上方原生指南执行。

需要回滚时按 PR 的 squash 提交逐个新建 revert PR，先撤回依赖后合并功能的集成层，再决定是否回退独立的电脑端工具；不重写主线历史。撤回代码不涉及应用数据迁移或设备卸载。
