# X7P (`x7p`)

级别：`device-verified`。目标描述：`target.json`。

本目录只保存**该目标的身份、约束和可选覆盖**；通用实现位于各功能目录的 `universal/`，不从这里推断其他型号能力。

## 固定库

`dictpen-lib target x7p` 会校验 SHA-256 后复制：

- `core/x7p/libs/libjsapi_pensdk.so` → `libs/arm64/libjsapi_pensdk.so`（`4350be7041dc…`，功能 `core`）
- `power/x7p/libs/libjsapi_pensdk_power.so` → `libs/arm64/libjsapi_pensdk_power.so`（`deadfe1c7be1…`，功能 `power`）

没有选中的功能不会复制其库；已有不同内容时默认拒绝覆盖，需显式 `--force`。

## 来源

- sha256:951c2561c27777e1f970c1ba6ef425303e4e1c52e942dd18d33f9823f29d2d9d
- sha256:782aef0291c16c6c6be1a97cf91b5268b520bf617199649bf9cf6d267c6b6ae4
