# 目录与解析规则

框架按**能力**组织，不按整机型号堆仓库。每个能力目录只有两类实现：

```
camera/
  universal/          # 跨目标可用的实现或适配器
  <target>/           # 仅当该目标有独立实现时存在
http/
  universal/
core/
  universal/
  x7p/                # 目标覆盖，必须重新导出完整功能接口
storage/
  universal/
  a6p/                # 已核对的对象参数 KV 覆盖
...
targets/
  <id>/target.json    # 身份、约束、可选固定库
  <id>/adapter.mjs    # 显式 inspect/bind，不代表 ABI 认证
```

解析顺序是 `feature/<target>/index.js` → `feature/universal/index.js`，目标 ID 必须显式选择。原生层在 `native/`，使用 C++23 + Makefile，只暴露 C ABI；公共 TypeScript 声明在根 `index.d.ts` 和功能目录内，`pnpm typecheck` 检查。`configure` 把这个选择固化成静态 `dictpen-lib.generated.js`，不在设备上做运行时探测。目标覆盖必须重新导出该功能的完整公共接口，不能只导出额外函数。

`targets/<id>/target.json` 的 `libraries` 只列出已验证的随包二进制：源路径必须在仓库内、目标路径必须在调用方工作目录的 `libs/` 内、SHA-256 必须匹配；通知文件同样复制。没有库的目标只写配置，不产生二进制。

**边界：** 特征代码不读取目标清单、不扫描设备、不修改系统目录；缺失功能返回 `ENOTSUP`，缺授权返回 `EACCES`，完整性失败返回 `EINTEGRITY`。`universal` 不是“所有型号均已实机验证”的同义词。
