TARGETS := cvi x3s-chn-std
TARGET_ARCH_cvi := armv7l
TARGET_CXX_cvi := $(HOME)/.local/opt/gcc-linaro-6.3.1-2017.05/bin/arm-linux-gnueabihf-g++

TARGET_ARCH_x3s-chn-std := aarch64
TARGET_CXX_x3s-chn-std := zig c++ -target aarch64-linux-gnu.2.29

ifeq ($(TARGET),x7p)
TARGETS += x7p
TARGET_ARCH_x7p := aarch64
endif
