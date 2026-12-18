# PR #3 模块化审查与上游同步

2026-12-18 核对 main 修订 `cdca914edfbf090b45aa7d24cbf2f18dd17313c8`。#3 原 head 为 `bddbe1e`，GitHub 状态为 CONFLICTING；本次使用隔离工作树 merge main，不强推、不覆盖原工作区、不合并 PR。

## 审查结论与修正

- PM 目录已符合按能力组织：`features/pm/index.ts` → `universal/index.ts` → 实现，显式注入 HTTP，不静态加载可选 native，不把服务可达当授权。保留独立入口，不加入 core 的通用域名单。
- CLI 两处纯 JS 名单容易不同步，且漏掉 main 新增 buffer/querystring。改为每个 feature 旁的 `feature.json` 精确声明 native 布尔值，由共享 `cli/features.ts` 校验；configure、generate 和 build 使用相同发布契约。清单随 npm 包发布，不依赖源码目录猜测。
- 已发布包只有 dist，不应要求随包 native 源目录存在。应用 build 优先取 dist/native 的选定目标模块；无产物时，仅 source checkout 可尝试构建已声明 native feature。缺少源码/库明确失败。库仍经一致性、cert 和 ELF ABI 校验。
- 保留 main 新增 OS、buffer/querystring、设备 uvu 测试框架、SDK 子模块及 CVI Linaro/C++14 配置。保留 #3 的 X3s 显式目标、App/Page、PM 和 native HTTP 响应归一化，不撤销上游测试框架。
- storage 公共类型签名保留 #3 的精确二进制/文本约束，测试改用实际 tsc CLI；不再因 TS7 API 不兼容跳过。
- 根测试显式限定 test/*.test.*，不递归运行 build 中研究仓库。文档反映模块清单和统一构建路径，示例 UI 使用视口单位且保留上游测试界面。

新增回归先观察元数据读取缺失、configure 错误接受未注册模块失败，再实现校验。buffer/querystring/PM 纯 JS generate 不依赖 native build，未知清单不静默猜测。

## 验证边界

本轮针对源码/模块注册、锁文件、发布结构、CLI 构建 fixture 与类型/根回归，不重新安装或修改词典笔。此前 X7p 证据仍绑定当时的实现修订；不能将本次主机同步冒称为重新真机验收。最终测试计数与 GitHub 可合并状态见 PR 更新说明。
