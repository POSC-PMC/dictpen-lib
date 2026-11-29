/* Host test for the production callback, with the SDK's real JSValue layout.
 * Only exception delivery is substituted (no Falcon/QuickJS runtime on host). */
#include <assert.h>
#include <math.h>
#include <quickjs/quickjs.h>

extern JSCFunction pensdk_challenge;
static int error;
JSValue JS_ThrowTypeError(JSContext *ctx, const char *fmt, ...) {
    (void)ctx; (void)fmt; error = 1; return JS_EXCEPTION;
}
JSValue JS_ThrowRangeError(JSContext *ctx, const char *fmt, ...) {
    (void)ctx; (void)fmt; error = 2; return JS_EXCEPTION;
}
static void expect(JSValue input, uint32_t expected) {
    error = 0;
    JSValue out = pensdk_challenge(NULL, JS_UNDEFINED, 1, &input);
    assert(!error && JS_IsNumber(out));
    double n = JS_VALUE_GET_TAG(out) == JS_TAG_INT ? (double)JS_VALUE_GET_INT(out) : JS_VALUE_GET_FLOAT64(out);
    assert(n == (double)expected);
}
static void reject(int argc, JSValue input, int reason) {
    error = 0;
    JSValue out = pensdk_challenge(NULL, JS_UNDEFINED, argc, argc ? &input : NULL);
    assert(JS_IsException(out) && error == reason);
}
int main(void) {
    expect(JS_NewInt32(NULL, 0), 0x5a17c3e1u);
    expect(JS_NewInt32(NULL, 1), 0x5a17c3e0u);
    expect(JS_NewUint32(NULL, 0x5a17c3e1u), 0);
    expect(JS_NewUint32(NULL, 0x7fffffffu), 0x25e83c1eu);
    expect(JS_NewUint32(NULL, 0x80000000u), 0xda17c3e1u);
    expect(JS_NewUint32(NULL, 0xffffffffu), 0xa5e83c1eu);
    expect(__JS_NewFloat64(NULL, -0.0), 0x5a17c3e1u);
    reject(0, JS_UNDEFINED, 1);
    reject(2, JS_NewInt32(NULL, 7), 1);
    reject(1, JS_UNDEFINED, 1);
    reject(1, JS_NULL, 1);
    reject(1, JS_TRUE, 1);
    reject(1, JS_MKPTR(JS_TAG_STRING, NULL), 1);
    reject(1, JS_MKPTR(JS_TAG_BIG_INT, NULL), 1);
    reject(1, JS_MKPTR(JS_TAG_OBJECT, NULL), 1);
    reject(1, JS_NewInt32(NULL, -1), 2);
    reject(1, __JS_NewFloat64(NULL, 4294967296.0), 2);
    reject(1, __JS_NewFloat64(NULL, 1.25), 2);
    reject(1, __JS_NewFloat64(NULL, NAN), 2);
    reject(1, __JS_NewFloat64(NULL, INFINITY), 2);
    reject(1, __JS_NewFloat64(NULL, -INFINITY), 2);
    puts("challenge host test: valid/invalid inputs passed");
    return 0;
}
