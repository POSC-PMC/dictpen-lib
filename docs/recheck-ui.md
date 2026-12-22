# Falcon 页面、调试与案例复核（2026-12-22）

范围：离线快照 `sdk-dec22/pages.json`，按路径核读 `body`，应用 42 页、调试 8 页、案例 6 页。审查顺序：清点路径 → 核对正文及例外 → 对照工作区源码 → 记录待验项。下列路径均为快照键；案例和组件说明不是目标固件的能力清单。未下载附件或执行示例。

## 两个优先核对的接口

集成结果：以下为修改前的发现。本轮已在 `editResult` 中将显式 `editConfirmed:false` 判为取消；页面退订在没有令牌时使用注册的包装回调，保留数字 0。分别见[输入法回归](../test/media.test.mjs)和[双页面回归](../test/falcon-app.test.mjs)。这些是模拟宿主测试，不改变下述待核实的固件参数。

1. `/app/keyboard`：先订阅，再用 JSON 字符串启动会话；按 UUID 分流，只有确认才覆盖原值。页面警告不要在信号栈关闭，但示例只是同步转调，未真正退栈。[媒体适配器](../features/media/universal/media.ts) 的 `openKeyboard` 用零延迟定时器退出信号栈，去重后关闭再交付结果。审阅时 `editResult` 识别 `editCanceled/canceled/cancel`，但带 `editConfirmed:false` 和 `text` 的回复可能被当作确认。回归应保留旧值，覆盖空串确认、取消、异会话、重复回包和卸载。文档的 `text`、`Number`、`closeTextEdit(uuid)` 与此实现的 `contents`、`NumberPreferred`、无参关闭分属待核对的宿主契约，不宜全局替换。
2. `/app/event/global`、`/app/event/model`：应用自发事件局限于本应用，原生全局及模块事件可跨应用送达。文档按回调注销，未指定回调可能清掉本应用同名订阅。[页面基类](../features/core/universal/falcon-app.ts) 的 `on` 保存宿主返回的 token，释放时传给 `off`；若宿主返回空值，可能误清其他页面监听。[页面作用域](../features/core/universal/core.ts) 的 `listen` 则保留包装回调。用两个页面同时订阅同一事件，分别在 token 型和回调型宿主验证卸载一个后另一个仍收到事件。

## 页面与渲染

| 快照路径 | 证据与 SDK 落点 |
| --- | --- |
| `/app/global`、`/app/life`、`/app/event/jump` | 区分应用与页面实例、安装资源与私有数据。入口为 index；显式 Page 首次加载绑定根组件，重入更新参数。页名与跨应用 URI 不同，关页和退出应用也不同。`createFalconApp` 登记默认基类，更新 `options`，转发生命周期，卸载最终释放；隐藏不等于释放。 |
| `/app/event/common`、`/app/event/touch`、`/app/modelUse/use` | 点击、长按与触摸是组件事件；左滑返回依赖原生页对象，拦截后需自行处理退出并注销监听。定位和滚动依赖页面 `$dom` 与 ref，不是浏览器 DOM。矩形返回示例在 `size` 处截断，勿据此补全类型。 |
| `/app/css/common/box`、`/app/css/common/common`、`/app/css/common/flex`、`/app/css/css-base`、`/app/css/css-screen` | 默认 border-box、溢出裁剪、纵向 Flex；按数字分配剩余空间，不套用浏览器三项 flex 简写。设计宽度缩放、750rpx 整宽与视窗百分比是不同策略；`100wh` 与单位表矛盾。[示例页](../examples/device-test/src/pages/index/index.vue) 用 vw/vh；`setViewPort` 控制宿主布局，`createViewport` 做等比居中坐标换算，勿重复缩放。 |
| `/app/css/common/line_grad`、`/app/css/common/other`、`/app/css/common/shadow` | CSS 线性渐变限双色，背景图覆盖底色；透明度取 0 到 1，阴影偏移可负、模糊半径非负。优先验纯色可读性，再加效果。 |
| `/app/css/common/transform`、`/app/css/common/transition`、`/app/css/css-animation` | 原生变换复位要显式设回原值。属性列表与逗号连接多套 transition 简写并非同一语法；后者有打包限制。动画按目标编译器验证，页面计时器仅管理调度。 |
| `/app/css/font`、`/app/css/text`、`/app/css/less`、`/app/css/theme` | 字形和字重受系统字库回退影响，行高等于字号有截字风险。Less 导入用相对路径，主题需先编入再切换；示例目录 `global/globals` 写法不一，核对所用 falcon-ui 版本。 |
| `/app/ui/base`、`/app/ui/div`、`/app/ui/text`、`/app/ui/richtext` | 组件索引不是完整支持表。容器默认不滚动，正文用独立文本节点，保留首尾空白用数据绑定。富文本只组合 span、br、image，不能自嵌；嵌套点击按外层标识核验。 |
| `/app/ui/scroller`、`/app/ui/slider`、`/app/ui/seekbar` | 滚动区要有尺寸且滚动方向与排列轴一致；时间节流与位移采样分别验证。轮播方向初始化后固定；进度步长应整除区间，拖动预览与最终提交分开。 |
| `/app/ui/input`、`/app/ui/textarea`、`/app/ui/modal` | 单行编辑不依赖 click，多行软键盘默认关闭。原生编辑控件与系统输入会话不是同一接口。弹层分别核对焦点、穿透和退出，非浮动弹层可能触发底页隐藏。 |
| `/app/pic`、`/app/ui/image`、`/app/ui/image-frame`、`/app/ui/lottie` | 下载内置和 Base64 是编译期操作；图片需来源与尺寸，检查加载结果。帧序列和矢量动画用本地资源，后者限制图片、文字和遮罩；页面隐藏时显式暂停。 |
| `/app/ui/canvas`、`/app/ui/qrcode` | 画布应探测上下文入口，绘制尺寸为正；画布有径向渐变并不代表 CSS 支持。二维码需要内容值。两者都不是子组件容器，也不是核心 SDK 提供的绘制后端。 |
| `/app/simulator/intro`、`/app/simulator/attention` | 插件依赖模拟器路径；macOS 另有运行环境和 CLI 版本条件。实时预览不能验证固件字体、键盘或触控。 |

## 调试证据与开源案例

| 快照路径 | 使用边界 |
| --- | --- |
| `/debug/chrome/app`、`/debug/chrome/chrome`、`/debug/chrome/dom` | 定位堆栈优先未压缩 JS；预编译、压缩、封包分开判断。Chrome 检查依赖宿主调试支持，换页后刷新节点视图。文档脚本名不是本仓库命令。 |
| `/debug/memory/leak`、`/debug/memory/leak_screen` | 首次载入模块可常驻；预热后比较相同退出点的对象增量和到根的持有链。重点查共享响应式对象、监听和计时器，单次上涨不足以定性。基类释放时 `sleep` 应以 `ECLOSED` 结束。 |
| `/debug/performance/analysis`、`/debug/performance/loss`、`/debug/test/monkey` | 区分重复绘制和圆角裁剪子内容的成本，可先压平背景层。随机输入及诊断依赖调试构建。[帧样本统计](../features/benchmark/universal/frame-samples.ts) 区分定时、动画回调与呈现来源，不负责采集或证明物理帧率。 |
| `/opensource/case1`、`/opensource/case3` | 公板展示组件组合，浏览器预览依赖跨源隔离；空调案例可核对轮播、按钮和遮罩，不证明硬件控制可用。 |
| `/opensource/case2`、`/opensource/case4` | 指针旋转与数字分隔符闪烁分别适合检查递归延时和周期任务；用页面计时器验证隐藏暂停、重现不重复启动、卸载不再更新。 |
| `/opensource/case5`、`/opensource/case6` | 手表的 240×320 只是案例画布。厂测将屏幕、容差和测试条分开配置；`createViewport.toRaw` 需要独立校准矩阵，未配置时报 `ENOTSUP`。 |

## 交接

仅新增本页，回滚时移除此页即可。未改源码、未构建、未连接设备。后续先用模拟宿主复测上述两项差异，再按型号和固件记录屏幕、字库、触控校准及输入会话契约；至少两次进入与退出，分别记录显示、实体触控、监听残留和内存变化。快照未包含的图片、下载包、截断内容及各机型行为均未验证。
