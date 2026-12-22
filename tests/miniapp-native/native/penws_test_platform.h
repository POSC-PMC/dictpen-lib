#ifndef PENWS_TEST_PLATFORM_H
#define PENWS_TEST_PLATFORM_H
/* Windows host only: socket/TLS calls below are in-process fault-injection
 * functions, never Winsock operations. pthreads are real winpthreads. */
#include <winsock2.h>
#include <ws2tcpip.h>
#include <openssl/ssl.h>
#include <openssl/rand.h>
#include <openssl/sha.h>
#include <openssl/evp.h>
#include <stdatomic.h>
#ifndef EAI_SYSTEM
#define EAI_SYSTEM (-11)
#endif
#ifndef O_NONBLOCK
#define O_NONBLOCK 0x800
#endif
#ifndef F_GETFL
#define F_GETFL 3
#define F_SETFL 4
#endif
#define MSG_NOSIGNAL 0
/* Linux interface inventory is simulated on the Windows host. */
#define IFNAMSIZ 16
#define SIOCGIFCONF 0x8912
struct ifreq { char ifr_name[IFNAMSIZ]; struct sockaddr ifr_addr; };
struct ifconf { int ifc_len; struct ifreq *ifc_req; };
static int test_getsockname(int, struct sockaddr*, socklen_t*);
static int test_ioctl(int, unsigned long, struct ifconf*);
#define getsockname test_getsockname
#define ioctl test_ioctl
/* Match POSIX bitmap semantics; tests never call Winsock select. */
#undef FD_ZERO
#undef FD_SET
#define FD_ZERO(s) memset((s), 0, sizeof(*(s)))
#define FD_SET(fd, s) ((void)(fd), (void)(s))
static int test_socket(int, int, int);
static int test_connect(int, const struct sockaddr*, size_t);
static int test_fcntl(int, int, ...);
static int test_select(int, fd_set*, fd_set*, fd_set*, struct timeval*);
static int test_send(int, const void*, size_t, int);
static int test_recv(int, void*, size_t, int);
static int test_close(int);
static int test_getsockopt(int, int, int, void*, socklen_t*);
static int test_setsockopt(int, int, int, const void*, socklen_t);
static int test_getaddrinfo(const char*, const char*, const struct addrinfo*, struct addrinfo**);
static void test_freeaddrinfo(struct addrinfo*);
static int test_pthread_create(pthread_t*, const pthread_attr_t*, void* (*)(void*), void*);
static int test_pthread_join(pthread_t, void**);
static int test_clock_gettime(int, struct timespec*);
static void* test_malloc(size_t);
static void* test_calloc(size_t, size_t);
static void* test_realloc(void*, size_t);
static char* test_strdup(const char*);
static const SSL_METHOD* test_TLS_client_method(void);
static SSL_CTX* test_SSL_CTX_new(const SSL_METHOD*);
static void test_SSL_CTX_free(SSL_CTX*);
static long test_SSL_CTX_ctrl(SSL_CTX*, int, long, void*);
static void test_SSL_CTX_set_verify(SSL_CTX*, int, void*);
static int test_SSL_CTX_load_verify_locations(SSL_CTX*, const char*, const char*);
static int test_SSL_CTX_set_default_verify_paths(SSL_CTX*);
static int test_SSL_set1_host(SSL*, const char*);
static X509_VERIFY_PARAM* test_SSL_get0_param(SSL*);
static int test_X509_VERIFY_PARAM_set1_ip_asc(X509_VERIFY_PARAM*, const char*);
static long test_SSL_get_verify_result(const SSL*);
static SSL* test_SSL_new(SSL_CTX*);
static void test_SSL_free(SSL*);
static int test_SSL_set_fd(SSL*, int);
static long test_SSL_ctrl(SSL*, int, long, void*);
static int test_SSL_connect(SSL*);
static int test_SSL_get_error(const SSL*, int);
static int test_SSL_write(SSL*, const void*, int);
static int test_SSL_read(SSL*, void*, int);
#define pthread_create test_pthread_create
#define pthread_join test_pthread_join
#define socket test_socket
#define connect test_connect
#define fcntl test_fcntl
#define select test_select
#define send test_send
#define recv test_recv
#define close test_close
#define getsockopt test_getsockopt
#define setsockopt test_setsockopt
#define getaddrinfo test_getaddrinfo
#define freeaddrinfo test_freeaddrinfo
#define clock_gettime test_clock_gettime
#define malloc test_malloc
#define calloc test_calloc
#define realloc test_realloc
#define strdup test_strdup
#define TLS_client_method test_TLS_client_method
#define SSL_CTX_new test_SSL_CTX_new
#define SSL_CTX_free test_SSL_CTX_free
#define SSL_CTX_ctrl test_SSL_CTX_ctrl
#define SSL_CTX_set_verify test_SSL_CTX_set_verify
#define SSL_CTX_load_verify_locations test_SSL_CTX_load_verify_locations
#define SSL_CTX_set_default_verify_paths test_SSL_CTX_set_default_verify_paths
#define SSL_set1_host test_SSL_set1_host
#define SSL_get0_param test_SSL_get0_param
#define X509_VERIFY_PARAM_set1_ip_asc test_X509_VERIFY_PARAM_set1_ip_asc
#define SSL_get_verify_result test_SSL_get_verify_result
#define SSL_new test_SSL_new
#define SSL_free test_SSL_free
#define SSL_set_fd test_SSL_set_fd
#define SSL_ctrl test_SSL_ctrl
#define SSL_connect test_SSL_connect
#define SSL_get_error test_SSL_get_error
#define SSL_write test_SSL_write
#define SSL_read test_SSL_read
#endif
