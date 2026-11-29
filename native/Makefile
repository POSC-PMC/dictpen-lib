# DictPen native library. C++23, GCC or Clang; no system modification.
CXX ?= c++
AR ?= ar
CPPFLAGS ?= -Iinclude
CXXFLAGS ?= -std=c++23 -O2 -Wall -Wextra -Wpedantic
BUILD_DIR ?= build
PREBUILTS ?= prebuilds
TRIPLE ?= host
TMPDIR ?= $(BUILD_DIR)/tmp
export TMPDIR
export TEMP := $(TMPDIR)
export TMP := $(TMPDIR)
LIB := $(BUILD_DIR)/libdictpen.a
OBJ := $(BUILD_DIR)/src/version.o
TEST := $(BUILD_DIR)/tests/version_test
.PHONY: all test prebuilt clean compile-commands
all: $(LIB)
	@mkdir -p $(TMPDIR)
$(BUILD_DIR)/src/version.o: src/version.cpp include/dictpen/version.hpp
	@mkdir -p $(dir $@) $(TMPDIR)
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) -c $< -o $@
$(LIB): $(OBJ)
	$(AR) rcs $@ $^
$(TEST): tests/version_test.cpp $(LIB)
	@mkdir -p $(dir $@) $(TMPDIR)
	$(CXX) $(CPPFLAGS) $(CXXFLAGS) $< $(LIB) -o $@
test: $(TEST)
	$(TEST)
prebuilt: $(LIB)
	@mkdir -p $(PREBUILTS)/$(TRIPLE)
	cp $(LIB) $(PREBUILTS)/$(TRIPLE)/
	@echo "prebuilt: $(PREBUILTS)/$(TRIPLE)/libdictpen.a"
# clice/clangd can read this file; bear is optional and only used on demand.
compile-commands:
	@command -v bear >/dev/null 2>&1 || { echo "bear is required for compile-commands"; exit 1; }
	bear -- $(MAKE) clean all
clean:
	rm -rf $(BUILD_DIR)
