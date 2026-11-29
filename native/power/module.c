#include <jsmodules/JSCModuleExtension.h>
#include <string.h>
#include "reader.h"

static const char module_name[] = "pensdk_power";
static const char method[] = "readPercent";

static JSValue fail(JSContext *ctx, const char *code)
{
    JSValue err = JS_NewError(ctx);
    if (JS_IsException(err)) return JS_EXCEPTION;
    JSValue text = JS_NewString(ctx, code);
    if (JS_IsException(text)) goto drop_error;
    if (JS_DefinePropertyValueStr(ctx, err, "code", JS_DupValue(ctx, text), JS_PROP_C_W_E) < 0) {
        JS_FreeValue(ctx, text);
        goto drop_error;
    }
    if (JS_DefinePropertyValueStr(ctx, err, "message", text, JS_PROP_WRITABLE | JS_PROP_CONFIGURABLE) < 0)
        goto drop_error;
    return JS_Throw(ctx, err);

drop_error:
    JS_FreeValue(ctx, err);
    return JS_EXCEPTION;
}

static JSValue read_percent(JSContext *ctx, JSValueConst self, int argc, JSValueConst *argv)
{
    (void)self; (void)argv;
    if (argc != 0) return fail(ctx, "EINVAL");
    int value = pensdk_read_capacity();
    if (value == POWER_UNAVAILABLE) return fail(ctx, "ENOTSUP");
    if (value < 0 || value > 100) return fail(ctx, "EINTEGRITY");
    return JS_NewInt32(ctx, value);
}

static int publish(JSContext *ctx, JSModuleDef *module)
{
    JSValue api = JS_NewObject(ctx);
    if (JS_IsException(api)) return -1;
    JSValue fn = JS_NewCFunction(ctx, read_percent, method, 0);
    if (JS_IsException(fn)) goto drop_api;
    if (JS_DefinePropertyValueStr(ctx, api, method, JS_DupValue(ctx, fn), JS_PROP_C_W_E) < 0) {
        JS_FreeValue(ctx, fn);
        goto drop_api;
    }
    if (JS_SetModuleExport(ctx, module, method, fn) < 0) goto drop_api;
    return JS_SetModuleExport(ctx, module, "default", api);

drop_api:
    JS_FreeValue(ctx, api);
    return -1;
}

static JSModuleDef *load(JSContext *ctx, const char *name)
{
    if (!name || strcmp(name, module_name) != 0) return NULL;
    JSModuleDef *module = JS_NewCModule(ctx, module_name, publish);
    if (!module || JS_AddModuleExport(ctx, module, method) < 0 ||
        JS_AddModuleExport(ctx, module, "default") < 0) return NULL;
    return module;
}

__attribute__((visibility("default"))) void custom_init_jsapis(void)
{
    registerCModuleLoader(module_name, load);
}
