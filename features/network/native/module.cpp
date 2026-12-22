#include "quickjs/quickjs.h"
#include "transport.hpp"
#include "tls.hpp"
#include "runtime.hpp"
#include "plain.hpp"
#include "crypto.hpp"
#include <chrono>
#include <memory>
#include <mutex>
#include <pthread.h>
#include <thread>

extern "C" void registerCModuleLoader(const char*, JSModuleDef* (*)(JSContext*, const char*));

namespace dictpen::network {
namespace {
JSClassID id{};
std::mutex registration;
std::atomic_uint handles{};

// One outstanding operation per handle. Only the JS thread touches QuickJS.
struct Handle {
    Handle* next = nullptr;
    TlsSocket socket;
    PlainSocket plain;
    bool usePlain = false;
    std::mutex bufferMutex;
    std::string buffer;
    std::thread worker;
    std::atomic_bool stop{}, ready{};
    Response result;
    ~Handle() {
        stop = true;
        if (worker.joinable()) worker.join();
        --handles;
    }
    void run(Request request, int port) noexcept {
        try {
            request.cancel = &stop;
            if (request.method == "tcp" || request.method == "udp") {
                usePlain = true;
                result.error = plain.connect(request.url, port, request.method == "udp", request.timeoutMs, &stop);
            } else if (request.method == "connect") {
                usePlain = false;
                result.error = socket.connect(request.url, port, request.caFile, request.timeoutMs, &stop,
                                              request.clientCert, request.clientKey);
            } else if (usePlain && request.method == "read")
                result.error = plain.read(request.maxBytes, result.body, request.timeoutMs, &stop);
            else if (usePlain && request.method == "write")
                result.error = plain.write(request.body, request.timeoutMs, &stop);
            else if (request.method == "read")
                result.error = socket.read(request.maxBytes, result.body, request.timeoutMs, &stop);
            else if (request.method == "write")
                result.error = socket.write(request.body, request.timeoutMs, &stop);
            else result = perform(request);
        } catch (...) { result.error = "ENET"; }
        ready = true;
    }
};

// The eight-handle quota includes enqueued jobs. No allocation in the finalizer.
class Reclaimer {
    pthread_mutex_t mutex = PTHREAD_MUTEX_INITIALIZER;
    pthread_cond_t changed = PTHREAD_COND_INITIALIZER;
    Handle* pending = nullptr;
    bool shuttingDown = false;
    std::thread thread{[this] {
        for (;;) {
            pthread_mutex_lock(&mutex);
            while (!pending && !shuttingDown) pthread_cond_wait(&changed, &mutex);
            auto* job = pending;
            if (job) pending = job->next;
            pthread_mutex_unlock(&mutex);
            if (!job) return;
            delete job;
        }
    }};
public:
    void enqueue(Handle* h) {
        pthread_mutex_lock(&mutex);
        h->next = pending;
        pending = h;
        pthread_cond_signal(&changed);
        pthread_mutex_unlock(&mutex);
    }
    ~Reclaimer() {
        pthread_mutex_lock(&mutex);
        shuttingDown = true;
        pthread_cond_signal(&changed);
        pthread_mutex_unlock(&mutex);
        thread.join();
        pthread_cond_destroy(&changed);
        pthread_mutex_destroy(&mutex);
    }
};

Reclaimer& reclaimer() {
    static Reclaimer queue;
    return queue;
}

void retire(Handle* h) {
    if (!h) return;
    h->stop = true;
    if (h->worker.joinable()) reclaimer().enqueue(h);
    else delete h;
}

void destroy(JSRuntime*, JSValue value) {
    retire(static_cast<Handle*>(JS_GetOpaque(value, id)));
}

JSValue create(JSContext* ctx, JSValueConst, int, JSValueConst*) {
    if (!curlReady()) return JS_ThrowInternalError(ctx, "EUNSUPPORTED");
    try { reclaimer(); } catch (...) { return JS_ThrowInternalError(ctx, "EBUSY"); }
    if (handles.fetch_add(1) >= 8) {
        --handles;
        return JS_ThrowInternalError(ctx, "EBUSY");
    }
    auto* h = new (std::nothrow) Handle;
    if (!h) { --handles; return JS_ThrowOutOfMemory(ctx); }
    auto obj = JS_NewObjectClass(ctx, id);
    if (JS_IsException(obj)) delete h;
    else JS_SetOpaque(obj, h);
    return obj;
}

bool text(JSContext* ctx, JSValueConst arg, std::string& out, size_t limit) {
    if (!JS_IsString(arg)) { JS_ThrowTypeError(ctx, "EINVAL"); return false; }
    size_t n;
    const char* data = JS_ToCStringLen(ctx, &n, arg);
    if (!data) return false;
    auto release = [ctx](const char* p) { JS_FreeCString(ctx, p); };
    std::unique_ptr<const char, decltype(release)> owner(data, release);
    if (n > limit) { JS_ThrowRangeError(ctx, "ETOOBIG"); return false; }
    out.assign(data, n);
    return true;
}

bool bytes(JSContext* ctx, JSValueConst arg, std::string& out, size_t limit) {
    if (JS_IsString(arg)) return text(ctx, arg, out, limit);
    size_t n = 0;
    auto* data = JS_GetArrayBuffer(ctx, &n, arg);
    if (!data) return false;
    if (n > limit) { JS_ThrowRangeError(ctx, "ETOOBIG"); return false; }
    out.assign(reinterpret_cast<const char*>(data), n);
    return true;
}

JSValue cryptBytes(JSContext* ctx, JSValueConst, int argc, JSValueConst* args) try {
    if (argc != 6 || !JS_IsNumber(args[5])) return JS_ThrowTypeError(ctx, "EINVAL");
    int32_t count;
    std::string op, data, key, iv, aad, output;
    if (JS_ToInt32(ctx, &count, args[5]) || !text(ctx, args[0], op, 12) ||
        !bytes(ctx, args[1], data, 1048592) || !bytes(ctx, args[2], key, 1048576) ||
        !bytes(ctx, args[3], iv, 12) || !bytes(ctx, args[4], aad, 1048576)) return JS_EXCEPTION;
    auto error = crypto(op, data, key, iv, aad, count, output);
    if (!error.empty()) return JS_ThrowInternalError(ctx, "%s", error.c_str());
    return JS_NewArrayBufferCopy(ctx, reinterpret_cast<const uint8_t*>(output.data()), output.size());
} catch (...) { return JS_ThrowOutOfMemory(ctx); }

template<bool extended>
JSValue start(JSContext* ctx, JSValueConst, int argc, JSValueConst* args) try {
    constexpr int base = extended ? 10 : 7;
    if (argc < base || argc > base + 256 || (argc - base) % 2) return JS_ThrowTypeError(ctx, "EINVAL");
    auto* h = static_cast<Handle*>(JS_GetOpaque(args[0], id));
    if (!h) return JS_ThrowTypeError(ctx, "ECLOSED");
    if (h->worker.joinable()) return JS_ThrowInternalError(ctx, "EBUSY");
    Request r;
    int32_t port, limit;
    if (!text(ctx, args[1], r.method, 8) || !text(ctx, args[2], r.url, 8192)) return JS_EXCEPTION;
    for (int i : {3, 5, 6}) if (!JS_IsNumber(args[i])) return JS_ThrowTypeError(ctx, "EINVAL");
    if (JS_ToInt32(ctx, &port, args[3]) || JS_ToInt32(ctx, &r.timeoutMs, args[5]) || JS_ToInt32(ctx, &limit, args[6])) return JS_EXCEPTION;
    if (limit < 1 || limit > 8388608 || r.timeoutMs < 1 || r.timeoutMs > 120000) return JS_ThrowRangeError(ctx, "EINVAL");
    r.maxBytes = limit;
#ifdef DICTPEN_CA_FILE
    r.caFile = DICTPEN_CA_FILE;
#endif
    if (!bytes(ctx, args[4], r.body, 8388608)) return JS_EXCEPTION;
    if constexpr (extended) {
        if (!text(ctx, args[7], r.clientCert, 65536) || !text(ctx, args[8], r.clientKey, 65536)) return JS_EXCEPTION;
        if (!JS_IsNumber(args[9])) return JS_ThrowTypeError(ctx, "EINVAL");
        if (JS_ToBool(ctx, args[9])) {
            using Clock = std::chrono::steady_clock;
            const auto end = Clock::now() + std::chrono::milliseconds(r.timeoutMs);
            r.onChunk = [h, end](const char* chunk, size_t n) {
                constexpr size_t capacity = 128 * 1024;
                if (n > capacity) return false;
                while (!h->stop && Clock::now() < end) {
                    {
                        std::lock_guard<std::mutex> lock(h->bufferMutex);
                        if (h->buffer.size() <= capacity - n) {
                            h->buffer.append(chunk, n);
                            return true;
                        }
                    }
                    std::this_thread::sleep_for(std::chrono::milliseconds(5));
                }
                return false;
            };
        }
    }
    size_t budget = 32768;
    for (int i = base; i < argc; i += 2) {
        auto& [key, value] = r.headers.emplace_back();
        if (!text(ctx, args[i], key, 256) || !text(ctx, args[i+1], value, budget)) return JS_EXCEPTION;
        budget -= value.size();
    }
    h->ready = false;
    h->worker = std::thread(&Handle::run, h, std::move(r), port);
    return JS_UNDEFINED;
} catch (...) { return JS_ThrowInternalError(ctx, "ENOMEM"); }

JSValue pollResult(JSContext* ctx, JSValueConst, int argc, JSValueConst* args) {
    auto* h = argc ? static_cast<Handle*>(JS_GetOpaque(args[0], id)) : nullptr;
    if (!h || !h->worker.joinable()) return JS_ThrowTypeError(ctx, "ECLOSED");
    Response r;
    const bool done = h->ready.load();
    {
        std::lock_guard<std::mutex> lock(h->bufferMutex);
        r.body.swap(h->buffer);
    }
    if (!r.body.empty()) r.status = -1;
    else {
        if (!done) return JS_NULL;
        h->worker.join();
        r = std::move(h->result);
        h->result = {};
    }
    JSValue out = JS_NewObject(ctx);
    if (JS_IsException(out)) return out;
    auto fail = [&] { JS_FreeValue(ctx, out); return JS_EXCEPTION; };
    auto put = [&](const char* name, JSValue v) {
        return !JS_IsException(v) && JS_DefinePropertyValueStr(ctx, out, name, v, JS_PROP_C_W_E) >= 0;
    };
    if (!put("status", JS_NewInt32(ctx, r.status)) || !put("error", JS_NewString(ctx, r.error.c_str())) ||
        !put("body", JS_NewArrayBufferCopy(ctx, reinterpret_cast<const uint8_t*>(r.body.data()), r.body.size()))) return fail();
    JSValue headers = JS_NewArray(ctx);
    if (JS_IsException(headers)) return fail();
    auto append = [&](JSValue array, uint32_t index, JSValue value) {
        return !JS_IsException(value) && JS_DefinePropertyValueUint32(ctx, array, index, value, JS_PROP_C_W_E) >= 0;
    };
    uint32_t i = 0;
    for (auto& [key, value] : r.headers) {
        JSValue pair = JS_NewArray(ctx);
        if (JS_IsException(pair) || !append(pair, 0, JS_NewStringLen(ctx, key.data(), key.size())) ||
            !append(pair, 1, JS_NewStringLen(ctx, value.data(), value.size()))) {
            JS_FreeValue(ctx, pair);
            JS_FreeValue(ctx, headers);
            return fail();
        }
        if (!append(headers, i++, pair)) { JS_FreeValue(ctx, headers); return fail(); }
    }
    if (!put("headers", headers)) return fail();
    return out;
}

JSValue closeHandle(JSContext*, JSValueConst, int argc, JSValueConst* args) {
    auto* h = argc ? static_cast<Handle*>(JS_GetOpaque(args[0], id)) : nullptr;
    if (h) { JS_SetOpaque(args[0], nullptr); retire(h); }
    return JS_UNDEFINED;
}

struct Method { const char* name; JSCFunction* fn; int argc; };
const Method methods[] = {{"create", create, 0}, {"start", start<false>, 7}, {"startEx", start<true>, 10},
                          {"crypt", cryptBytes, 6}, {"poll", pollResult, 1}, {"close", closeHandle, 1}};
int init(JSContext* ctx, JSModuleDef* module) {
    for (auto m : methods) {
        auto fn = JS_NewCFunction(ctx, m.fn, m.name, m.argc);
        if (JS_IsException(fn) || JS_SetModuleExport(ctx, module, m.name, fn) < 0) return -1;
    }
    return 0;
}
JSModuleDef* load(JSContext* ctx, const char* name) {
    std::lock_guard<std::mutex> lock(registration);
    if (!id) JS_NewClassID(&id);
    JSClassDef def{};
    def.class_name = "NetworkHandle";
    def.finalizer = destroy;
    auto* rt = JS_GetRuntime(ctx);
    if (!JS_IsRegisteredClass(rt, id) && JS_NewClass(rt, id, &def) < 0) return nullptr;
    auto* mod = JS_NewCModule(ctx, name, init);
    if (!mod) return nullptr;
    for (auto m : methods) if (JS_AddModuleExport(ctx, mod, m.name) < 0) return nullptr;
    return mod;
}
} // namespace
} // namespace dictpen::network

extern "C" __attribute__((visibility("default"))) void custom_init_jsapis() {
    registerCModuleLoader("dictpenlib_network", dictpen::network::load);
}
