#include <jsmodules/JSCModuleExtension.h>

extern JSCFunction pensdk_challenge;
static const char module_id[] = "pensdk_native";
static const char function_id[] = "challenge";

static int publish(JSContext *ctx, JSModuleDef *module)
{
    JSValue api = JS_NewObject(ctx);
    if (JS_IsException(api)) return -1;

    JSValue fn = JS_NewCFunction(ctx, pensdk_challenge, function_id, 1);
    if (JS_IsException(fn)) goto drop_api;
    /* Both forms of import reference the same function. Define an own property
     * without invoking an inherited setter on Object.prototype. */
    if (JS_DefinePropertyValueStr(ctx, api, function_id, JS_DupValue(ctx, fn), JS_PROP_C_W_E) < 0) {
        JS_FreeValue(ctx, fn);
        goto drop_api;
    }
    /* JS_SetModuleExport consumes its value, including on failure. */
    if (JS_SetModuleExport(ctx, module, function_id, fn) < 0) goto drop_api;
    return JS_SetModuleExport(ctx, module, "default", api);

drop_api:
    JS_FreeValue(ctx, api);
    return -1;
}

static JSModuleDef *open_module(JSContext *ctx, const char *name)
{
    if (!name) return NULL;
    /* Falcon can offer an import to multiple loaders. Match the terminating NUL too. */
    for (size_t i = 0; i < sizeof module_id; ++i)
        if (name[i] != module_id[i]) return NULL;

    JSModuleDef *module = JS_NewCModule(ctx, module_id, publish);
    if (!module || JS_AddModuleExport(ctx, module, "default") < 0 ||
        JS_AddModuleExport(ctx, module, function_id) < 0) return NULL;
    return module;
}

__attribute__((visibility("default"))) void custom_init_jsapis(void)
{
    registerCModuleLoader(module_id, open_module);
}
