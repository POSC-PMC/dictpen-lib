MODULE ?= dictpenlib_$(FEATURE)
SOURCES ?= $(shell find features/$(FEATURE)/native -name '*.cpp' 2>/dev/null | sort)
SDK_INCLUDE ?= third_party/iot_miniapp_sdk/include
SDK_SOURCE_DIR ?= third_party/iot_miniapp_sdk/src/jqutil_v2
SDK_SOURCES ?= $(sort $(wildcard $(SDK_SOURCE_DIR)/*.cpp))
FEATURE_STD ?= c++14
-include features/$(FEATURE)/native/feature.mk

include make/targets.mk
CROSS_CXX ?= $(TARGET_CXX_$(TARGET))
BUILD_DIR := build/native/$(TARGET)/$(NATIVE_ABI)/$(QUICKJS_VERSION)-$(QUICKJS_BIGNUM)/$(FEATURE)
OUTPUT_DIR := dist/native/$(TARGET)
OUTPUT := $(OUTPUT_DIR)/libjsapi_$(MODULE).so
FEATURE_OBJECTS := $(patsubst features/$(FEATURE)/native/%.cpp,$(BUILD_DIR)/feature/%.o,$(SOURCES))
SDK_OBJECTS := $(patsubst $(SDK_SOURCE_DIR)/%.cpp,$(BUILD_DIR)/sdk/%.o,$(SDK_SOURCES))
OBJECTS := $(FEATURE_OBJECTS) $(SDK_OBJECTS)

.PHONY: build check FORCE
build: check $(OUTPUT)
	@node scripts/native-receipt.mjs "$(OUTPUT)" "$(NATIVE_ABI)" "$(QUICKJS_VERSION)" "$(QUICKJS_BIGNUM)"

check:
	@node scripts/native-receipt.mjs --check "$(NATIVE_ABI)" "$(QUICKJS_VERSION)" "$(QUICKJS_BIGNUM)"
	@test -n "$(filter $(TARGET),$(TARGETS))" && test "$(words $(TARGET))" = 1 || { echo 'Unknown TARGET: $(TARGET). Supported targets: $(TARGETS)' >&2; exit 1; }
	@test -f "$(SDK_INCLUDE)/quickjs/quickjs.h" || { echo 'Initialize the SDK submodule or set SDK_INCLUDE to its include directory' >&2; exit 1; }
	@test -n "$(CROSS_CXX)" || { echo 'Set CROSS_CXX to the target C++ compiler' >&2; exit 1; }

$(BUILD_DIR)/feature/%.o: features/$(FEATURE)/native/%.cpp | check
	@mkdir -p $(dir $@)
	$(CROSS_CXX) $(CPPFLAGS) -DDICTPEN_TARGET=$(TARGET) -I$(SDK_INCLUDE) $(CXXFLAGS) -std=$(FEATURE_STD) -fPIC -Wall -Wextra -MMD -MP -c $< -o $@

$(BUILD_DIR)/sdk/%.o: $(SDK_SOURCE_DIR)/%.cpp | check
	@mkdir -p $(dir $@)
	$(CROSS_CXX) $(CPPFLAGS) -I$(SDK_INCLUDE) $(CXXFLAGS) -std=c++14 -fPIC -MMD -MP -c $< -o $@

FORCE:

$(OUTPUT): $(OBJECTS) FORCE | check
	@mkdir -p $(dir $@)
	$(CROSS_CXX) -shared $(LDFLAGS) -o $@ $(OBJECTS) $(PLATFORM_LIBS) $(LDLIBS)

-include $(OBJECTS:.o=.d)
