#define _GNU_SOURCE 1
#include "reader.h"
#include <fcntl.h>
#include <unistd.h>

/* Linux power_supply capacity: canonical ASCII decimal and at most one LF. */
static int parse_percent(const char *s, size_t n) {
  if (n && s[n - 1] == '\n')
    --n;
  if (!n || n > 3 || (n > 1 && s[0] == '0'))
    return POWER_INVALID;
  int value = 0;
  for (size_t i = 0; i < n; ++i) {
    if (s[i] < '0' || s[i] > '9')
      return POWER_INVALID;
    value = 10 * value + (s[i] - '0');
  }
  return value <= 100 ? value : POWER_INVALID;
}

int pensdk_read_capacity(void) {
  int fd = open("/sys/class/power_supply/battery/capacity",
                O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
  if (fd < 0)
    return POWER_UNAVAILABLE;
  char buf[5]; /* One more byte than the longest valid value ("100\n"). */
  size_t used = 0;
  int result = POWER_INVALID;
  while (used < sizeof buf) {
    ssize_t n = read(fd, buf + used, sizeof buf - used);
    if (n < 0) {
      result = POWER_UNAVAILABLE;
      break;
    }
    if (n == 0) {
      result = parse_percent(buf, used);
      break;
    }
    used += (size_t)n;
  }
  return close(fd) == 0 ? result : POWER_UNAVAILABLE;
}
