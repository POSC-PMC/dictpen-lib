FEATURES := helloworld os
include make/targets.mk

BUILD_TARGETS := $(if $(strip $(TARGET)),$(TARGET),$(TARGETS))

.PHONY: all clean compile-commands $(FEATURES) network

all: $(FEATURES)

network:
	+@$(MAKE) -f make/native.mk FEATURE=network TARGET=$(TARGET) build

$(FEATURES):
	+@set -e; for target in $(BUILD_TARGETS); do \
		$(MAKE) -f make/native.mk FEATURE=$@ TARGET=$$target build; \
	done

compile-commands:
	+@set -e; for target in $(BUILD_TARGETS); do \
		case " $(TARGETS) " in *" $$target "*) ;; *) echo "Unknown TARGET: $$target. Supported targets: $(TARGETS)" >&2; exit 1;; esac; \
		mkdir -p "build/clice/$$target"; \
		bear --output "build/clice/$$target/compile_commands.json" -- $(MAKE) -B TARGET=$$target all; \
	done

clean:
	rm -rf build/native dist/native
