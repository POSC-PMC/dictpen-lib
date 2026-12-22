# 目录与解析规则

框架按**能力**组织，不按整机型号堆仓库。每个能力目录只有 `universal/` 和可选目标覆盖两类实现。根目录 `feature.json` 是 CLI 构建能力清单，精确声明该 feature 是否有 native 依赖；缺少或非法声明会被拒绝，不由目标名、入口 import 或扫描 native 目录猜测。它在发布包中随 `dist` 入口一同提供。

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
```

解析顺序是 `features/<name>/<target>/index.ts` → `features/<name>/universal/index.ts` → 根入口，目标 ID 必须显式选择。原生层默认 C++14 + Makefile；可选网络模块单独使用 C++17，均通过 C ABI 接入。公共 TypeScript 声明和 `pnpm typecheck` 是发布契约。`configure`/`generate` 把选择固化为 `dictpen-lib.json` 和 `libs/`，不在设备上做运行时探测。目标覆盖必须重新导出该功能的完整公共接口，不能只导出额外函数。

**边界：** 特征代码不读取目标清单、不扫描设备、不修改系统目录；缺失功能返回 `ENOTSUP`，缺授权返回 `EACCES`，完整性失败返回 `EINTEGRITY`。`universal` 不是“所有型号均已实机验证”的同义词。

开发套件默认构建 JS，native 必须以 nativeMode=package 显式启用；普通应用 build 不调用 make。jsTarget 选择 JSAPI/能力覆盖，nativeTarget/nativeAbi 与 QuickJS/BigNum、文件哈希匹配本地构建回执，不能以相同架构或营销型号替代 ABI 核对。默认 npm 发布范围不包含 dist/native；不依赖系统补库、共享 loader 修改或常驻组件。

渲染适配独立于硬件画像：测量端口提供 canvas-layout/renderer-layout 的实际布局尺寸，measureViewport 输出手动坐标映射。去自动缩放由显式应用级 display 端口负责；缺少已验证的端口返回 ENOTSUP，不根据硬件上报尺寸或 setter 名字猜测一比一缩放，也不由布局尺寸推断 raw 触控矩阵。
