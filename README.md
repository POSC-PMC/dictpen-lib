# 词典笔 miniapp SDK

面向 Falcon/QuickJS 的按需 JS/TS SDK。目标是让开发者不写 C、不安装系统扩展，用单个 `.amr` 分发应用。X7P 是首个适配目标；`X7` 的工具链配置不是 `X7P` 通过测试的证据。所有测试均区分主机、二进制验包与真机验证。

## 当前验证边界

[四页 X7P 示例包](examples/x7p-conformance/dist/8002936112900041.0_1_0.amr) 已在目标笔离线通过四个用例：JS 调用随包原生库并回传可复算的数值、读取电量、空白与内存采样，以及一次显式 KV 提交并立即读回。实测宿主为 Falcon 1.6.3 / API 1，屏幕 936×280。见[真机记录和截图](evidence/x7p/acceptance.md)。这验证了单包开发链，不代表 54 项需求全部实机通过。

## 开发入口

先按 [CLI 离线环境说明](packages/cli/README.md) 指向本机已有 Node 18、Falcon 工具；应用开发者无需交叉编译环境。

```sh
node packages/cli/bin/pensdk.cjs doctor
node packages/cli/bin/pensdk.cjs create ./hello-pen --appid 8001234567890000
node packages/cli/bin/pensdk.cjs build ./hello-pen
node packages/cli/bin/pensdk.cjs verify ./hello-pen/dist/8001234567890000.0_1_0.amr
```

appid 仅为格式示例，不代表在设备上空闲。构建不会安装或上传。离线打包依赖已安装的匹配版本 Falcon 工具和 Node 18；不要把宿主开发工具装在词典笔上。工作区主机测试运行 `npm test`。

```js
import {createPenSDK} from '@dictpen/sdk'
const pen = createPenSDK({falcon:$falcon})
const {width,height} = pen.device.info()
if (width && height) {
  const view = pen.layout.viewport({width,height,designWidth:400,designHeight:200})
  const center = view.toScreen(200,100)
}
```

- [核心接口、错误、生命周期与内存暂存](docs/core.md)；[文件与数据库](docs/data.md)；[网络与资源更新](docs/network.md)；[输入与媒体](docs/media.md)。
- [工作表逐项对照和能力缺口](docs/features.md)；[机型适配规范](docs/porting.md)；[X7P 配置](profiles/x7p.json)。
- [性能采样与触盘边界](docs/performance.md)；[真机操作与数据保护](docs/device-ops.md)。
- [SDK 维护者的原生构建说明](native/README.md)；[X7P 只读电量接口](docs/power.md)。

工具链仓库只提供本地构建入口，不包含第三方 Falcon 工具或交叉编译器安装包。需要制作本地交付副本时，可执行 `python -I -B scripts/bundle.py dist/dictpen-sdk-0.1.0.zip`（Python 3.9+，只创建新文件，不发布）。

团队原表的文件访问控制、miniapp 安装/卸载控制属于独立权限管理项目。这里的文件操作只针对应用自身的数据；资源更新不执行代码、不自行安装整包。私有上游和资源归档、未明示可分发的机型资料不作为 SDK 产物发布。
