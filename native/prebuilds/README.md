# 预编译布局

预期路径：

```
prebuilds/<target-triple>/libdictpen.a
prebuilds/<target-triple>/NOTICE.txt
```

`<target-triple>` 必须是实际构建并验证过的 ABI，例如由交叉工具链报告的 tuple；当前**没有**被团队确认的固定四套列表，因此这里不放占位库，也不把 `host` 当作设备 ABI。

生成示例（需对应工具链已安装）：

```bash
make -C native CXX=<triple>-g++ AR=<triple>-ar TRIPLE=<triple> prebuilt
```

发布包只复制清单中列出的文件，并记录 SHA-256；用户机器不需要编译器或 make。
