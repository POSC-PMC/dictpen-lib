#include "quickjs.h"

extern "C" void registerCModuleLoader(const char *name,
                                      JSModuleDef *(*loader)(JSContext *,
                                                             const char *));

#define DICTPEN_STRINGIFY_IMPL(value) #value
#define DICTPEN_STRINGIFY(value) DICTPEN_STRINGIFY_IMPL(value)

namespace dictpenlib_helloworld {

static JSValue helloWorld(JSContext *ctx, JSValueConst, int, JSValueConst *) {
  return JS_NewString(ctx,
                      "helloworld target: " DICTPEN_STRINGIFY(DICTPEN_TARGET));
}

static int module_init(JSContext *ctx, JSModuleDef *module) {
  return JS_SetModuleExport(ctx, module, "helloWorld",
                            JS_NewCFunction(ctx, helloWorld, "helloWorld", 0));
}

static JSModuleDef *module_load(JSContext *ctx, const char *name) {
  JSModuleDef *module = JS_NewCModule(ctx, name, module_init);
  if (!module || JS_AddModuleExport(ctx, module, "helloWorld") < 0)
    return nullptr;
  return module;
}

} // namespace dictpenlib_helloworld

extern "C" __attribute__((visibility("default"))) void custom_init_jsapis() {
  registerCModuleLoader("dictpenlib_helloworld",
                        &dictpenlib_helloworld::module_load);
}