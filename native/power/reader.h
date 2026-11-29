#ifndef PENSDK_POWER_READER_H
#define PENSDK_POWER_READER_H

enum { POWER_UNAVAILABLE = -1, POWER_INVALID = -2 };
/* Returns 0..100 or one of the negative status codes above. */
int pensdk_read_capacity(void);

#endif
