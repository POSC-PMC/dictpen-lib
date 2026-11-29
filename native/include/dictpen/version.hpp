#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/* Stable C ABI for the native layer; bindings must not expose C++ ABI. */
const char *dictpen_version(void);

#ifdef __cplusplus
}
#endif
