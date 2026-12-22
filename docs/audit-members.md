# 公开成员仓库复核 · 2026-12-22 10:12 UTC

**3 名公开成员，106 个自有公开仓库（含 32 个 fork）。新增 1 个手机设备仓，未发现新增词典笔应用或固件接口。**

通过 `gh api --paginate` 查 [POSC-PMC](https://api.github.com/orgs/POSC-PMC/public_members?per_page=100) 和 [penosext](https://api.github.com/orgs/penosext/public_members?per_page=100) 的公开成员，分别为 0 和 3 人。按 `type=owner` 取公开仓，[langningchen](https://api.github.com/users/langningchen/repos?type=owner&per_page=100) 61、[qq112293](https://api.github.com/users/qq112293/repos?type=owner&per_page=100) 0、[wyxdlz54188](https://api.github.com/users/wyxdlz54188/repos?type=owner&per_page=100) 45，均与 `public_repos` 一致。[ls-jl](https://api.github.com/users/ls-jl) 为 `User`，29 仓另计。公开成员为零不代表组织无人。

## 逐仓对账

- [原 104 仓台账](sources-penosext-community.md#附录104-个成员自有公开仓库筛选台账)的仓名、fork 标记全部匹配；加上[上轮](recheck-members.md)的 `langningchen/jishiyu-anki`，105 仓无缺失。唯一新增 [wyxdlz54188/UniXNU-kebab](https://github.com/wyxdlz54188/UniXNU-kebab/blob/6c21b99126f9c2a19e4bed37300585c52c0a2bcc/README.md#L3-L5) 为 fork，[板级声明](https://github.com/wyxdlz54188/UniXNU-kebab/blob/6c21b99126f9c2a19e4bed37300585c52c0a2bcc/board.toml#L3) 指向 OnePlus 8T / SM8250。两次采集间仅打包工作流变化，按后一次提交核验。
- 现有文档有固定修订可比的 13 仓中，12 仓与已有修订一致；仅 [cph-ng 前进一条提交](https://github.com/langningchen/cph-ng/compare/59466b2e214c52c988b73a3cf74be97d84c10ccd...98f8519a08675ae78dbcccc97066dc85fe078176)，改动 4 份包清单和锁文件，仍是 VS Code 竞赛编程工具。其余仓不据推送时间断言提交未变。
- 固定 106 个默认分支提交，递归查树；`android_kernel_oneplus_sm8250`、`oneplus8tkernel` 截断后分子树补齐。共 255,750 项（233,494 个文件对象路径、22,230 个目录、26 个子模块引用），含根在内复算 22,336 个树对象号均匹配。筛查仓库说明、路径和 README，未递归子模块或逐行审计全部源码。
- 忽略大小写后，96 仓有根 README；连同变体及 `docs/README.md`，核对 108 条路径、106 个不同对象。原缺项 [OldTerm](https://github.com/wyxdlz54188/OldTerm/blob/43a1e0a86d91c018a512658273d775466410f1dc/Readme.md#L1) 实为 `Readme.md`。余下 10 仓中，三处资料入口见下；另七仓补查入口或配置：`ClassWeb` 为 PHP 站点，`OIBingo`、`Picture` 使用 Wrangler，`XMOJ` 有 911 个 `.cpp` 路径，`cy2zfsjqsyzx` 与 `iptv` 含网页部署工作流，`mobileterminal` 内嵌终端说明及 iOS 构建流程。未见新增 Falcon 工程证据。

## SDK 取舍

[九棵已审树](recheck-member-files.md)的完整提交号均未变，沿用两应用、三项管理工具、三处资料入口及一份 Buildroot 配置的分层结论。`miniapp` 与 `LoliAPP` 先核齐实际构建输入，再按目标校验原生模块导出、动态库依赖及符号版本；S6 的 Spell 注册仍需链接证据。内核路径中的 `falcon`、Buildroot 通用软件包及单份板级配置都不构成新机型支持。未执行第三方脚本、构建或真机验证。
