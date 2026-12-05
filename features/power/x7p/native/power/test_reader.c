/* Host only. Exercise the exact production reader with deterministic short
 * reads and failures. No SDK headers, device, sysfs access or configurable
 * production path. */
#define _GNU_SOURCE 1
#include <assert.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#ifndef O_CLOEXEC
#define O_CLOEXEC 0x10000000 /* test bits on Windows only */
#endif
#ifndef O_NOFOLLOW
#define O_NOFOLLOW 0x20000000
#endif

static const char *data;
static size_t length, offset, chunk;
static int opens, reads, closes, fail_open, fail_read_at, fail_close;
static int fake_open(const char *path, int flags) {
  assert(++opens == 1);
  assert(strcmp(path, "/sys/class/power_supply/battery/capacity") == 0);
  assert(flags == (O_RDONLY | O_CLOEXEC | O_NOFOLLOW));
  return fail_open ? -1 : 27;
}
static int fake_read(int fd, void *out, size_t n) {
  assert(fd == 27 && closes == 0 && ++reads <= 5 && n > 0 && n <= 5);
  if (reads == fail_read_at)
    return -1;
  if (n > chunk)
    n = chunk;
  if (n > length - offset)
    n = length - offset;
  memcpy(out, data + offset, n);
  offset += n;
  return (int)n;
}
static int fake_close(int fd) {
  assert(fd == 27 && ++closes == 1);
  return fail_close ? -1 : 0;
}
#undef open
#undef read
#undef close
#define open fake_open
#define read fake_read
#define close fake_close
#include "reader.c"

static void check(const char *s, size_t len, int expected) {
  data = s;
  length = len;
  offset = 0;
  opens = reads = closes = 0;
  assert(pensdk_read_capacity() == expected);
  assert(opens == 1 && closes == !fail_open);
  if (fail_open)
    assert(reads == 0);
}
int main(void) {
  for (chunk = 1; chunk <= 5; chunk++) {
    char text[5];
    for (int i = 0; i <= 100; i++) {
      int n = snprintf(text, sizeof text, "%d\n", i);
      check(text, (size_t)n, i);
      check(text, (size_t)n - 1, i);
    }
    const char *bad[] = {"",       "\n",         "101",   "999", "1000",
                         "100\n0", "1000000000", "1.2",   "1e1", "-1",
                         "+4",     "0x10",       "01",    "00",  " 4",
                         "4 ",     "4\r\n",      "5\n\n", "6%",  "7\nfoo"};
    for (size_t i = 0; i < sizeof bad / sizeof bad[0]; i++)
      check(bad[i], strlen(bad[i]), POWER_INVALID);
    check("6\0", 2, POWER_INVALID);
  }
  chunk = 2;
  fail_open = 1;
  check("66\n", 3, POWER_UNAVAILABLE);
  fail_open = 0;
  for (int i = 1; i <= 3; i++) {
    fail_read_at = i;
    check("66\n", 3, POWER_UNAVAILABLE);
  }
  fail_read_at = 0;
  fail_close = 1;
  check("66\n", 3, POWER_UNAVAILABLE);
  return 0;
}
