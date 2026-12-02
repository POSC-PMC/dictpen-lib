#include "jqutil_v2/jqutil.h"
#include "jsmodules/JSCModuleExtension.h"
#include "jquick_config.h"
#include <exception>

#define DICTPEN_STRINGIFY_IMPL(value) #value
#define DICTPEN_STRINGIFY(value) DICTPEN_STRINGIFY_IMPL(value)

namespace dictpenlib_helloworld {

using namespace JQUTIL_NS;

static const std::vector<std::string> exports = {"helloWorld"};

static void helloWorld(JQFunctionInfo &info) {
  info.GetReturnValue().Set("helloworld target: " DICTPEN_STRINGIFY(DICTPEN_TARGET));
}

static int module_init(JSContext *ctx, JSModuleDef *module) {
  try {
    auto env = JQModuleEnv::CreateModule(ctx, module, "dictpenlib_helloworld");
    auto function = JQFunctionTemplate::New(env, "helloWorld");
    function->setFunc(helloWorld);
    JSValue value = function->GetFunction();
    if (JS_IsException(value)) {
      env->setModuleExportFailed();
      return -1;
    }
    env->setModuleExport("helloWorld", value);
    env->setModuleExportDone(JS_UNDEFINED, exports);
    return 0;
  } catch (const std::exception &error) {
    JS_ThrowInternalError(ctx, "%s", error.what());
    return -1;
  }
}

DEF_MODULE_LOAD_FUNC_EXPORT(dictpenlib_helloworld, module_init, exports)

} // namespace dictpenlib_helloworld

extern "C" JQUICK_EXPORT void custom_init_jsapis() {
  registerCModuleLoader("dictpenlib_helloworld",
                       &dictpenlib_helloworld::dictpenlib_helloworld_module_load);
}