# 原生层

本目录是 C++23 静态库骨架，使用 `make` 构建；`CXX=g++` 或 `CXX=clang++` 均可。当前只包含稳定的 C ABI `dictpen_version()`，用于验证工程链，不代表 HTTP、WebSocket 等功能已实现。

```bash
make -C native            # build/libdictpen.a
make -C native test       # C++ host test
make -C native CXX=clang++ test
make -C native TRIPLE=aarch64-linux-gnu prebuilt   # 需对应交叉工具链
```

库只暴露 C ABI；C++ 类型不跨模块边界。默认不在用户电脑上构建：发布包按目标 ABI 携带预编译库，源码构建是维护者/可选路径。当前尚未固定“四套指令集”的具体 triple，不能用未确认的 ABI 名称冒充已构建产物。

## 语言服务器

`clice` 和 `clangd` 都可读取 `compile_commands.json`。本机有 `bear` 时运行：

```bash
make -C native compile-commands
```

生成文件不提交；编辑器把语言服务器指向 `native/` 即可。没有 `bear` 时，用编译器的 `-MJ`/构建系统导出等效数据库，不要把手工猜测的编译参数写进仓库。

## 预编译件

`prebuilds/<triple>/libdictpen.a` 是发布布局；仓库只保留布局说明，不提交占位二进制。生成、签名和校验属于发布流程，最终 ABI 列表由团队确认后写入 `docs/native.md`。
