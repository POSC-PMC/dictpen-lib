MODULE ?= dictpenlib_$(FEATURE)
SOURCES ?= $(shell find features/$(FEATURE)/native -name '*.cpp' 2>/dev/null | sort)
-include features/$(FEATURE)/native/feature.mk

include make/targets.mk
CROSS_CXX ?= $(TARGET_CXX_$(TARGET))
QUICKJS_INCLUDE ?= third_party/quickjs
BUILD_DIR := build/native/$(TARGET)/$(FEATURE)
OUTPUT_DIR := dist/native/$(TARGET)
OUTPUT := $(OUTPUT_DIR)/libjsapi_$(MODULE).so
FEATURE_OBJECTS := $(patsubst features/$(FEATURE)/native/%.cpp,$(BUILD_DIR)/feature/%.o,$(SOURCES))
OBJECTS := $(FEATURE_OBJECTS)

.PHONY: build check
build: check $(OUTPUT)

check:
	@test -n "$(filter $(TARGET),$(TARGETS))" && test "$(words $(TARGET))" = 1 || { echo 'Unknown TARGET: $(TARGET). Supported targets: $(TARGETS)' >&2; exit 1; }
	@test -f "$(QUICKJS_INCLUDE)/quickjs.h" || { echo 'Set QUICKJS_INCLUDE to a directory containing a compatible quickjs.h' >&2; exit 1; }
	@test -n "$(CROSS_CXX)" || { echo 'Set CROSS_CXX to the target C++ compiler' >&2; exit 1; }

$(BUILD_DIR)/feature/%.o: features/$(FEATURE)/native/%.cpp | check
	@mkdir -p $(dir $@)
	$(CROSS_CXX) $(CPPFLAGS) -DDICTPEN_TARGET=$(TARGET) -I$(QUICKJS_INCLUDE) $(CXXFLAGS) -std=c++23 -fPIC -Wall -Wextra -MMD -MP -c $< -o $@

$(OUTPUT): $(OBJECTS) | check
	@mkdir -p $(dir $@)
	$(CROSS_CXX) -shared $(LDFLAGS) -o $@ $(OBJECTS) $(PLATFORM_LIBS) $(LDLIBS)

-include $(OBJECTS:.o=.d)