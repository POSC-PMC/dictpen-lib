FEATURE_STD := c++17
# This module uses the QuickJS C API directly, not the SDK's JQ utility layer.
SDK_SOURCES :=
ifeq ($(strip $(TARGET)),)
$(error Select an explicit network TARGET with matching libcurl headers and libraries)
endif
ifeq ($(TARGET),x7p)
override CPPFLAGS += -DDICTPEN_CA_FILE=\"/etc/ssl/certs/ca-certificates.crt\"
endif
LDLIBS += $(if $(CURL_LIB),$(CURL_LIB),-lcurl) $(if $(CRYPTO_LIB),$(CRYPTO_LIB),-lcrypto) -pthread
