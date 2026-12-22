# miniapp-native：Falcon 主机构建适配器

这是 Node 构建入口，不是设备端 `features` 选项。包内提供 `penws` 的 C 源、编译和暂存校验；不附带目标头文件、OpenSSL、工具链、键盘程序或词库。构建不联网。仅使用可信本地配置：`compiler` 是运行在主机上的命令参数数组。

## 接入

在消费项目的 Falcon 构建适配器中导出 `prepare` 和 `validate`，或手动调用下列两个函数。`project` 是消费项目绝对路径，`root` 是每次、每目标单独创建且已忽略的干净暂存目录；不要复用失败的目录。示例中的 glibc 版本仅演示参数格式，需按目标固件核实。

```js
const { prepareNative, validateNative } = require("dictpen-lib/miniapp-native/build");
const profile = {
  arch: "aarch64",
  quickjs: "20200705",
  bigNum: false,
  penws: {
    triple: "aarch64-linux-gnu.2.26",
    compiler: ["zig", "cc"],
    quickjsInclude: "toolchain/include/quickjs",
    opensslInclude: "toolchain/include",
    opensslLib: "toolchain/lib",
    opensslLink: "shared",
  },
};
async function build(project, root, target, compileFalcon) {
  const context = { project, root, target, profile };
  await prepareNative(context);
  await compileFalcon(context); // 复制 libs、assets，生成 .falcon_/manifest.json 和 cert
  await validateNative(context);
}
```

- 相对输入路径基于 `project`。默认源为包内 `native/ws/penws.c`，可由 `penws.source` 覆盖。仓库检出可使用已初始化的 `third_party/iot_miniapp_sdk/include/quickjs`；安装包需显式指定 `quickjsInclude`，以目标 QuickJS 头为准。
- 仅支持显式 ARM 或 AArch64、QuickJS 20200705、非 bignum、版本化 glibc 三元组。`arch: "arm"` 要求 `arm-linux-gnueabihf.主.次` 和已核实的 `penws.cpu`；最终 ELF 必须是 EABI5 hard-float。不同 libc 不混用。`systemIme` 标志只做目标限制，不实现输入法绑定。
- 使用 OpenSSL 1.1 的目标头（含 `openssl/opensslconf.h`）与 `libssl.so.1.1`、`libcrypto.so.1.1`，动态依赖由固件提供。静态链接改用 `opensslLink: "static"`、两个同名 PIC `.a` 和 `opensslLicense` 文件，逐成员核对 ELF 并仅导出 `custom_init_jsapis`，许可写至 `.falcon_/licenses/OpenSSL.txt`，须纳入清单。
- `build/penws.json` 为本地版本 3 回执：绑定目标配置、C 源、头文件树、库、静态许可和输出的 SHA-256，不写入编译命令或主机绝对路径。验证会重新读取输入，检查 `libs/arm` 或 `libs/arm64` 下的原生库、`.falcon_` 副本和清单证书。回执不代表已验证固件符号、运行时依赖或实际加载。
- `require("dictpen-lib/miniapp-native/verify-libs").verifyLibraries(root, builtDirectory, arch, extraModules)` 独立校验 `penws` 和额外模块，返回相对路径到 SHA-256 的映射。`arch` 必填，`builtDirectory` 可传 `null` 以只检查暂存库。

## 可选外部键盘

只为显式 `target: "x7p"`、AArch64、上述 QuickJS ABI 开启 `profile.penws.cloudKeyboard: true`。`profile.keyboard` 须给出 `module`（模块标识）、`library`（外部已编译共享库路径）、`sha256` 和 `resources` 数组。每项包含 `source`、`path`（仅 `assets/rime/` 下的相对路径）、`sha256`。由消费方准备经许可的程序、词库及其许可声明，逐项固定 SHA-256。此适配器只暂存和验证，不下载、不编译外部键盘。

`dictpen-lib/miniapp-native/keyboard-build` 导出 `prepareKeyboard(context)` 和 `validateKeyboard(context)`，可独立使用；启用上述选项时主入口已自动调用，无需重复暂存。

## 运行与验收边界

静态导入 `import penws from 'penws'` 要求宿主加载库和注册模块成功。`connect()` 返回 `true` 表示已启动工作线程，不代表已握手；`false` 表示旧连接退出中，稍后再试；启动失败抛异常。工作线程排队，JS 主线程用 `poll()` 消费事件，退出时停止轮询并调用 `close()`。WSS 依赖固件信任链和正确时钟。文件接口接受原生路径，仅传入应用自管目录中的可信路径。

```sh
node --test tests/miniapp-native/build.test.cjs
python -I tests/miniapp-native/native/verify.py --ucrt UCRT64_ROOT
```

Node 用合成 ELF 与编译器替身测试构建契约。第二条为 Windows 主机实编 C 测试，要求 MSYS2 UCRT64 的 Clang、静态 crypto 和 winpthreads；模拟套接字与 TLS，覆盖弱网、超时、控制帧短写、线程回收等，不连接设备。另加 `--openssl-include DIR --openssl-lib DIR --quickjs-include DIR` 可用已安装的 `ziglang` 交叉检查 AArch64/glibc 2.26 的导出及动态依赖。目标固件加载、网络和输入体验仍需分别验收。
