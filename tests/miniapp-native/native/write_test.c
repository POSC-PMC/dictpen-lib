/* Run the production JS write binding on real files in the runner's fresh directory.
 * Only QuickJS value plumbing and POSIX/Windows differences are substituted. */
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <errno.h>
#include <sys/stat.h>
#include <io.h>
#include <fcntl.h>
#include <direct.h>
#include <windows.h>
#include <openssl/evp.h>

typedef struct { const char *text; size_t len; } JSValue;
typedef JSValue JSValueConst;
typedef struct { int ok; size_t size; } JSContext;
#define JS_NewObject(ctx) ((JSValue){0})
#define JS_NewBool(ctx, value) ((JSValue){NULL, (size_t)(value)})
#define JS_NewInt64(ctx, value) JS_NewBool(ctx, value)
#define JS_NewString(ctx, value) ((JSValue){value, 0})
#define JS_ToCString(ctx, v) ((v).text)
#define JS_ToCStringLen(ctx, lenptr, v) (*(lenptr) = (v).len, (v).text)
#define JS_FreeCString(ctx, value) ((void)(value))
#define js_permission(ctx, out, err, op) ((void)(err))
static void JS_SetPropertyStr(JSContext *ctx, JSValue out, const char *key, JSValue v) {
    (void)out;
    if (!strcmp(key, "ok")) ctx->ok = (int)v.len;
    if (!strcmp(key, "size")) ctx->size = v.len;
}

static int fail_rename;
static int replace_file(const char *src, const char *dst) {
    if (!fail_rename && MoveFileExA(src, dst, MOVEFILE_REPLACE_EXISTING)) return 0;
    errno = EACCES;
    return -1;
}
#define rename replace_file
#define mkdir(name, mode) _mkdir(name)
#define PENWS_WRITE_TEST 1
#include "../../../features/miniapp-native/native/ws/penws.c"

static int errors;
#define EXPECT(condition) do { if (!(condition)) { \
    fprintf(stderr, "FAIL write test line %d: %s\n", __LINE__, #condition); errors++; \
} } while (0)

static JSContext save(const char *name, size_t pathlen, const char *payload, size_t len) {
    JSContext result = {-1, 0};
    JSValue args[] = {{name, pathlen}, {payload, len}};
    js_write_file_b64(&result, (JSValue){0}, 2, args);
    return result;
}
#define SAVE(name, input) save(name, sizeof(name)-1, input, sizeof(input)-1)

static int matches(const char *name, const char *expected, size_t size) {
    FILE *file = fopen(name, "rb");
    if (!file) return 0;
    char data[32];
    size_t n = fread(data, 1, sizeof(data), file);
    fclose(file);
    return n == size && !memcmp(data, expected, size);
}

int main(void) {
    if (_mkdir("files") != 0) return 2; /* Never reuse an existing fixture. */
    FILE *tmp = fopen("files/out.tmp", "wb");
    if (!tmp) return 2;
    fputs("sentinel", tmp);
    fclose(tmp);
    JSContext result = SAVE("files/out", "AAEC");
    EXPECT(result.ok == 1 && result.size == 3 && matches("files/out", "\0\1\2", 3));
    EXPECT(matches("files/out.tmp", "sentinel", 8));
    result = SAVE("files/out", " T\tW\r\nE= ");
    EXPECT(result.ok == 1 && result.size == 2 && matches("files/out", "Ma", 2));
    result = SAVE("files/child/out", "TQ==");
    EXPECT(result.ok == 1 && result.size == 1 && matches("files/child/out", "M", 1));
    const char *bad[] = {"", " \t\n", "A", "AAA", "====", "A===", "=AAA", "AA=A",
                         "A=AA", "TQ==TQ==", "TQ==!", "AA!A", "AB==", "AAB=", "A\200AA"};
    for (size_t i = 0; i < sizeof(bad)/sizeof(bad[0]); i++) {
        if (save("files/out", 9, bad[i], strlen(bad[i])).ok != 0) {
            fprintf(stderr, "FAIL accepted bad input #%zu\n", i);
            errors++;
        }
        EXPECT(matches("files/out", "Ma", 2));
    }
    EXPECT(SAVE("files/out", "TQ==\0TQ==").ok == 0);
    EXPECT(SAVE("files/out\0suffix", "TQ==").ok == 0);
    EXPECT(matches("files/out", "Ma", 2));
    fail_rename = 1;
    EXPECT(SAVE("files/out", "TQ==").ok == 0);
    EXPECT(matches("files/out", "Ma", 2));
    EXPECT(matches("files/out.tmp", "sentinel", 8));
    if (errors) return 1;
    puts("PASS Base64 binary write, padding, embedded NUL, old data and temporary-file isolation");
    return 0;
}
