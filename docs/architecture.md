# 目录与解析规则

框架按**能力**组织，不按整机型号堆仓库。每个能力目录只有两类实现：

```
features/camera/
  universal/          # 跨目标可用的实现或适配器
  <target>/           # 仅当该目标有独立实现时存在
features/http/
  universal/
features/core/
  universal/
  x7p/                # 目标覆盖，必须重新导出完整功能接口
features/storage/
  universal/
  a6p/                # 已核对的对象参数 KV 覆盖
...
features/<name>/<target>/  # 仅当该目标有独立实现时存在
```

解析顺序是 `features/<name>/<target>/index.js` → `features/<name>/universal/index.js`，目标 ID 必须显式选择。原生层使用 C++23 + Makefile，只暴露 C ABI；公共 TypeScript 声明和 `pnpm typecheck` 是发布契约。`configure`/`generate` 把选择固化为 `dictpen-lib.json` 和 `libs/`，不在设备上做运行时探测。目标覆盖必须重新导出该功能的完整公共接口，不能只导出额外函数。

**边界：** 特征代码不读取目标清单、不扫描设备、不修改系统目录；缺失功能返回 `ENOTSUP`，缺授权返回 `EACCES`，完整性失败返回 `EINTEGRITY`。`universal` 不是“所有型号均已实机验证”的同义词。
