FEATURES := helloworld
include make/targets.mk

BUILD_TARGETS := $(if $(strip $(TARGET)),$(TARGET),$(TARGETS))

.PHONY: all clean $(FEATURES)

all: $(FEATURES)

$(FEATURES):
	+@set -e; for target in $(BUILD_TARGETS); do \
		$(MAKE) -f make/native.mk FEATURE=$@ TARGET=$$target build; \
	done

clean:
	rm -rf build/native dist/native