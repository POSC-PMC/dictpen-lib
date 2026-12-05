TARGETS := cvi x3s-chn-std
TARGET_ARCH_cvi := armv7l
TARGET_CXX_cvi := zig c++ -target arm-linux-gnueabihf.2.23

TARGET_ARCH_x3s-chn-std := aarch64
TARGET_CXX_x3s-chn-std := zig c++ -target aarch64-linux-gnu.2.29
