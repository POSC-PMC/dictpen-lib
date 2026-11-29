# Dictpen Universual Library

这是为词典笔应用开发的通用库，旨在提供各种在 JS 中与系统调用的基本能力，避免重复造轮子。

## 开始使用

```bash
npm install dictpen-lib
npx dictpen-lib configure // 选择你需要的功能
npx dictpen-lib target // 选择目标平台
```

选择目标平台后，项目将自动把所需的二进制依赖复制到 `./libs/` 目录中．

## 功能

提供以下功能：
- [ ] TODO

## 项目边界

该项目开发的是一个**通用库**，不包含任何应用逻辑。

该项目提供的所有内容都是对系统**零侵染**的，凡是需要预先安装或修改系统环境的功能都不在本项目范围内。
