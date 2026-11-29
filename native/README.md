# 原生模块：维护者入口

应用开发者不需要执行这里的命令。CLI 从 `prebuilds/x7p` 按 `pensdk.capabilities` 取已经编译好的 `.so`、校验 SHA-256，并把库和对应 NOTICE 一起放入应用包。不要把库复制到设备的系统目录。

| 能力声明 | 运行时导入 | 功能 |
|---|---|---|
| `native.challenge` | `pensdk_native` | 单次 uint32 → uint32 的内存计算；只用于独立验收。 |
| `power.battery` | `pensdk_power` | 单次显式读取固定电池容量节点，校验数据为 0–100 整数。无轮询、无路径参数、不更改设置。 |

维护者需要已有的 Zig 及合法取得的 Falcon/QuickJS 开发头文件（不是终端用户依赖）。当前预构建的编译器版本和头文件散列在每个 `manifest.json` 中。使用 `--out` 在新目录复建而不覆盖交付物：

```sh
python -I -B native/build.py --sdk /path/to/iot_miniapp_sdk --out /path/to/new-build/challenge
python -I -B native/power/build.py --help
node --test tests/native.test.cjs tests/power.test.cjs
```

第二个模块的完整构建命令见[电量后端说明](../docs/power.md)。两个模块各自有 C 源码、主机测试和单独的 NOTICE。应用内 `custom_init_jsapis` 注册合法的模块加载器；设备返回值必须独立验证，来路不明的 ELF、X7 的版本归档和未经授权的 SDK 静态库都不能作为替代实现。
