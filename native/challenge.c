#include <quickjs/quickjs.h>

JSValue pensdk_challenge(JSContext *ctx, JSValueConst self, int argc, JSValueConst *argv)
{
    (void)self;
    if (argc != 1 || !JS_IsNumber(argv[0]))
        return JS_ThrowTypeError(ctx, "challenge requires one uint32 Number");

    /* No JS_ToUint32: it coerces objects and wraps negative/out-of-range inputs. */
    const double n = JS_VALUE_GET_TAG(argv[0]) == JS_TAG_INT
        ? (double)JS_VALUE_GET_INT(argv[0]) : JS_VALUE_GET_FLOAT64(argv[0]);
    /* The positive test rejects NaN/Infinity before the C integer conversion. */
    if (n >= 0.0 && n <= (double)UINT32_MAX) {
        const uint32_t value = (uint32_t)n;
        if ((double)value == n)
            return JS_NewUint32(ctx, value ^ UINT32_C(0x5a17c3e1));
    }
    return JS_ThrowRangeError(ctx, "challenge argument is outside the uint32 domain");
}
