# 原生工程约定

团队本轮确定：单仓库、pnpm、C++23 + Makefile、GCC/Clang 均可、TypeScript 必用、原生库预编译分发；Rust 不采用。clice 作为可选 C++ 语言服务器，和 clangd 一样读取 `compile_commands.json`。

## 已落地

- `native/Makefile`：`CXX`、`AR`、`CPPFLAGS`、`CXXFLAGS` 可覆盖；默认 `-std=c++23`。
- `native/include/dictpen/version.hpp`：稳定 C ABI；C++ 类型不跨模块边界。
- `native/tests/version_test.cpp`：无第三方测试框架，`make -C native test` 运行。
- `tsconfig.json` + `pnpm typecheck`：严格检查公共 `.d.ts` 与类型夹具。
- `pnpm`：`package.json` 的 `packageManager` 固定为 `pnpm@11.18.0`。

## 待团队确认

1. **四套指令集**：讨论要求预编译四个版本，但未给出具体 triple。仓库只定义 `prebuilds/<triple>/` 布局，不填猜测的 ABI 名称。确认后把受支持 triple、工具链、SHA-256 和验证记录写入目标清单。
2. **C++ → TypeScript 生成**：`cpp2ts` 一类工具尚未选型。当前公共 `.d.ts` 是手写契约；生成器接入前必须先固定 C ABI/枚举/错误码，避免生成结果破坏已有类型。
3. **npm 分发方式**：默认发布预编译库，用户机器不构建；源码构建保留给维护者。内部 registry、包可见性和 tarball 校验流程需在发布前确定。

## Windows 注意

本机 MinGW/Clang 链接时曾因 `TEMP` 指向不可写目录失败；Makefile 已把 `TMPDIR/TEMP/TMP` 指向 `native/build/tmp`。时钟偏差会导致 make 的 “Clock skew detected” 警告，不影响产物。`compile_commands.json` 由 `bear` 按需生成，不提交。

pnpm 在 Windows 上创建默认符号链接会报 `EISDIR`；仓库的 `pnpm-workspace.yaml` 设置 `nodeLinker: hoisted`，用复制布局避免该问题。不要把 `node_modules/` 或 pnpm store 提交进仓库。
