/*
 * penws —— 词典笔 miniapp 的 WebSocket 客户端原生模块
 *
 * 适用于已核实缺少 WebSocket 客户端的 Falcon/QuickJS 宿主。
 *
 * 设计：
 *  - 纯 C（不碰 C++/STL），规避与设备 libstdc++ 的 ABI 差异；
 *  - 用框架公开的 C 接口 registerCModuleLoader 注册模块；
 *  - 网络在工作线程中运行，JS 侧 poll() 拉事件（不跨线程回调 JS）；
 *  - TLS 复用设备自带 OpenSSL 1.1.1（libssl.so.1.1 / libcrypto.so.1.1）。
 *
 * JS 用法：
 *   import penws from 'penws'
 *   penws.connect({ url: 'wss://example.org/path' })
 *   const raw = penws.poll()      // '\x1e' 分隔的事件串，空串表示没有事件
 *   penws.send('{"action":"send_msg","params":{...}}')
 *   penws.close()
 *   penws.status()                // idle|connecting|open|closed|error
 *   penws.detail()                // 人类可读的状态说明
 *
 * 事件（'\x1e' 分隔）：
 *   open
 *   msg <原始 JSON 文本>
 *   close <code>
 *   error <消息>
 */

#ifndef PENWS_WRITE_TEST
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <stdarg.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <time.h>
#include <sys/types.h>
#include <sys/stat.h>
#ifdef PENWS_TEST
#include "penws_test_platform.h" /* Offline syscall/TLS fault injection; no sockets. */
#else
#include <sys/socket.h>
#include <sys/select.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <net/if.h>
#include <sys/ioctl.h>
#endif
#include <limits.h>

#include <openssl/ssl.h>
#include <openssl/err.h>
#include <openssl/sha.h>
#include <openssl/evp.h>
#include <openssl/rand.h>

#ifndef PENWS_TEST
#include "quickjs.h"

/* 由设备运行时（libfalcon.so）提供，构建时保留为未定义符号 */
extern void registerCModuleLoader(const char* moduleName,
                                  JSModuleDef* (*loader)(JSContext*, const char*));
#endif

#define RS "\x1e"
#define WS_GUID "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
#define MAX_EVENT_BUFFER (8u * 1024 * 1024)
/* 12 MiB readFileB64 expands to 16 MiB plus JSON. Keep uploads compatible. */
#define MAX_OUTBOX (24u * 1024 * 1024)
#define MAX_SEND_MESSAGE (20u * 1024 * 1024)
#define MAX_MESSAGE (8u * 1024 * 1024)
#define MAX_HEADER (64u * 1024)
#define IO_TIMEOUT_MS 10000
/* 现场 TLS 成功握手尾部约 6.8 秒，且有 10 秒边界失败；握手与升级
 * 阶段使用更宽的一次性预算，证书/主机名校验保持不变。 */
#define HANDSHAKE_TIMEOUT_MS 20000
#define ADDRESS_TRY_MS 3000
#define CONNECT_TIMEOUT_MS 8000
/* 同一连接在约 40 秒零入站后仍收到匹配 Pong。接收停滞、Pong 和 JS 探活
 * 使用相同的恢复窗口，握手、写入及普通业务请求仍各用自己的期限。 */
#define PONG_TIMEOUT_MS 45000
/* 两次心跳检查的正常间隔是 WAIT_SLICE_MS(50ms)。超过这个值说明整个进程
 * 被挂起过（退后台冻结/整机休眠/长时间停顿），此时的 pong 期限不可信。 */
#define HEARTBEAT_STALL_MS 3000
#define WAIT_SLICE_MS 50
/* 到期只追赶已经可读的数据/分片，不等待网络；业务载荷会推进 pong_deadline，
 * 控制帧不推进。 */
#define PONG_DRAIN_BYTES (256u * 1024)
#define PONG_DRAIN_READS 32
#define PONG_DRAIN_MS 50

/* A buffer mutation either commits the whole record or leaves len/data unchanged. */
typedef struct { char* data; size_t len, cap; } buffer_t;
static void buf_init(buffer_t* b) { memset(b, 0, sizeof(*b)); }
static int buf_reserve(buffer_t* b, size_t need)
{
    if (need > SIZE_MAX - b->len - 1) return -1;
    size_t total = b->len + need + 1;
    if (total <= b->cap) return 0;
    size_t cap = b->cap ? b->cap : 1024;
    while (cap < total) {
        if (cap > SIZE_MAX / 2) { cap = total; break; }
        cap *= 2;
    }
    char* p = realloc(b->data, cap);
    if (!p) return -1;
    b->data = p; b->cap = cap;
    return 0;
}
static int buf_append(buffer_t* b, const void* p, size_t n)
{
    if (!n) return 0;
    if (buf_reserve(b, n)) return -1;
    memcpy(b->data + b->len, p, n);
    b->len += n; b->data[b->len] = 0;
    return 0;
}
static int buf_append_str(buffer_t* b, const char* p) { return buf_append(b, p, strlen(p)); }
static void buf_consume(buffer_t* b, size_t n)
{
    if (n > b->len) n = b->len;
    if (n < b->len) memmove(b->data, b->data + n, b->len - n);
    b->len -= n;
    if (b->data) b->data[b->len] = 0;
}

enum { ST_IDLE, ST_CONNECTING, ST_OPEN, ST_CLOSED, ST_ERROR };
enum { IO_ERROR = -1, IO_CANCELLED = -2, IO_TIMEOUT = -3, IO_RETRY = -4 };
typedef struct {
    char *url, *token, *headers;
    int ping_ms;
    int stop; /* g_lock; no volatile data races */
    int done; /* g_lock: all worker-owned resources released */
    int fd; /* worker only, including close */
    SSL* ssl;
    SSL_CTX* ssl_ctx;
    int peer_closed;
    int error_no;
    const char* error_op;
    int64_t next_ping, pong_deadline;
    /* 上一次心跳检查的时刻。线程被系统挂起（退后台冻结、整机休眠）时
     * CLOCK_MONOTONIC 继续走，醒来后 pong 期限早已过期，不能据此判对端失活。 */
    int64_t last_beat;
    int64_t last_beat_gap;
    uint64_t bytes_since_ping, frames_since_ping;
    size_t in_buffered;
    int64_t catchup_until; /* worker only; nonzero forbids waiting in control-frame writes */
    unsigned drain_reads, drain_frames, drain_cap_hit;
    size_t drain_bytes;
    unsigned char ping_payload[8];
    uint64_t ping_seq;
    int awaiting_pong;
    buffer_t outgoing; /* detached batch, owned by this worker */
    size_t outgoing_offset;
    size_t partial_data_counted; /* payload bytes of the incomplete data frame already counted */
} connection_t;
static pthread_mutex_t g_lock = PTHREAD_MUTEX_INITIALIZER;
/* Serializes connect/join/destruction, never acquired by a worker. */
static pthread_mutex_t g_lifecycle = PTHREAD_MUTEX_INITIALIZER;
static int g_state = ST_IDLE;
static char g_detail[512] = "空闲";
static char g_failure_event[560]; /* allocation-free error slot, returned before inbox */
static int g_error_no;
static char g_error_op[24];
static buffer_t g_inbox, g_outbox;
static size_t g_outstanding; /* queued + worker's detached batch; g_lock */
static uint64_t g_data_rx_bytes; /* inbound application-data payload bytes; g_lock */
static int g_ever_opened; /* current connection reached ST_OPEN; g_lock */
static connection_t* g_connection;
static pthread_t g_thread;
static int g_joinable;

static int64_t monotonic_ms(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}
static int stopped(connection_t* c)
{
    pthread_mutex_lock(&g_lock);
    int result = c->stop;
    pthread_mutex_unlock(&g_lock);
    return result;
}
static void set_state_locked(int st, const char* text)
{
    g_state = st;
    if (text) snprintf(g_detail, sizeof(g_detail), "%s", text);
}
static const char* permission_code(int error)
{
    return error == EACCES ? "EACCES" : error == EPERM ? "EPERM" : NULL;
}
static int capture_permission(connection_t* c, int error, const char* operation)
{
    if (!permission_code(error)) return 0;
    c->error_no = error; c->error_op = operation;
    return 1;
}
static void fail_locked(connection_t* c, const char* text)
{
    if (g_connection != c || c->stop) return;
    c->stop = 1;
    g_error_no = c->error_no;
    snprintf(g_error_op, sizeof(g_error_op), "%s", c->error_op ? c->error_op : "");
    const char* code = permission_code(g_error_no);
    if (code) {
        char detail[512];
        snprintf(detail, sizeof(detail), "%s (%s): %s", code, g_error_op, text);
        set_state_locked(ST_ERROR, detail);
    } else set_state_locked(ST_ERROR, text);
    snprintf(g_failure_event, sizeof(g_failure_event), "error %s", g_detail);
}
static int fail(connection_t* c, const char* text)
{
    pthread_mutex_lock(&g_lock);
    fail_locked(c, text);
    pthread_mutex_unlock(&g_lock);
    return -1;
}
static int push_event_parts(connection_t* c, const char* prefix, const char* data, size_t len)
{
    size_t a = strlen(prefix);
    pthread_mutex_lock(&g_lock);
    int rc = -1;
    if (g_connection == c && !c->stop) {
        size_t sep = g_inbox.len ? 1 : 0;
        if (a > MAX_EVENT_BUFFER || len > MAX_EVENT_BUFFER - a ||
            g_inbox.len > MAX_EVENT_BUFFER - a - len ||
            sep > MAX_EVENT_BUFFER - a - len - g_inbox.len) {
            fail_locked(c, "接收事件队列溢出，连接已停止");
        } else if (buf_reserve(&g_inbox, sep + a + len)) {
            fail_locked(c, "接收事件队列内存不足");
        } else {
            char* p = g_inbox.data + g_inbox.len;
            if (sep) *p++ = '\x1e';
            memcpy(p, prefix, a); p += a;
            if (len) memcpy(p, data, len);
            g_inbox.len += sep + a + len;
            g_inbox.data[g_inbox.len] = 0;
            rc = 0;
        }
    }
    pthread_mutex_unlock(&g_lock);
    return rc;
}
static int push_event(connection_t* c, const char* text) { return push_event_parts(c, text, "", 0); }

/* A wait never owns g_lock. Cancellation latency <= WAIT_SLICE_MS. */
static int wait_ready(connection_t* c, int writing, int64_t deadline)
{
    for (;;) {
        if (stopped(c)) return IO_CANCELLED;
        int64_t left = deadline - monotonic_ms();
        if (left <= 0) return IO_TIMEOUT;
        if (c->fd < 0 || c->fd >= FD_SETSIZE) return IO_ERROR;
        int ms = left < WAIT_SLICE_MS ? (int)left : WAIT_SLICE_MS;
        struct timeval tv = { ms / 1000, (ms % 1000) * 1000 };
        fd_set fds; FD_ZERO(&fds); FD_SET(c->fd, &fds);
        int rc = select(c->fd + 1, writing ? NULL : &fds, writing ? &fds : NULL, NULL, &tv);
        if (rc > 0) return stopped(c) ? IO_CANCELLED : 0;
        if (rc < 0 && errno != EINTR) return IO_ERROR;
    }
}
static int check_io(connection_t* c, int64_t deadline)
{
    if (stopped(c)) return IO_CANCELLED;
    return monotonic_ms() >= deadline ? IO_TIMEOUT : 0;
}
static int raw_write_all_progress(connection_t* c, const void* data, size_t len, int64_t deadline, int extend_ms)
{
    size_t sent = 0;
    while (sent < len) {
        int rc = check_io(c, deadline);
        if (rc) return rc;
        int n, writing = 1;
        if (c->ssl) {
            errno = 0;
            n = SSL_write(c->ssl, (const char*)data + sent, (int)(len - sent));
            int error_no = errno;
            if (n <= 0) {
                int err = SSL_get_error(c->ssl, n);
                if (err != SSL_ERROR_WANT_READ && err != SSL_ERROR_WANT_WRITE) {
                    if (err == SSL_ERROR_SYSCALL) capture_permission(c, error_no, "SSL_write");
                    return IO_ERROR;
                }
                writing = err == SSL_ERROR_WANT_WRITE;
            }
        } else {
            n = (int)send(c->fd, (const char*)data + sent, len - sent, MSG_NOSIGNAL);
            int error_no = n < 0 ? errno : 0;
            if (n < 0 && error_no == EINTR) continue;
            if (n <= 0 && !(n < 0 && (error_no == EAGAIN || error_no == EWOULDBLOCK))) {
                capture_permission(c, error_no, "send"); return IO_ERROR;
            }
        }
        if (n > 0) {
            sent += (size_t)n;
            /* 有进展就续期：期限约束的是「停滞」而不是整帧耗时，慢上行的大消息不应被切断。 */
            if (extend_ms > 0) {
                int64_t renewed = monotonic_ms() + extend_ms;
                if (renewed > deadline) deadline = renewed;
            }
            continue;
        }
        rc = wait_ready(c, writing, deadline);
        if (rc) return rc;
    }
    return 0;
}
static int raw_write_all(connection_t* c, const void* data, size_t len, int64_t deadline)
{
    return raw_write_all_progress(c, data, len, deadline, 0);
}
/* One nonblocking attempt; IO_TIMEOUT means WANT_READ/WANT_WRITE/EAGAIN.
 * Both ordinary reads and deadline catch-up preserve the same TLS/errno semantics. */
static int raw_read_now(connection_t* c, void* data, size_t len, int* writing)
{
    if (stopped(c)) return IO_CANCELLED;
    *writing = 0;
    int n;
    if (c->ssl) {
        errno = 0;
        n = SSL_read(c->ssl, data, (int)len);
        int error_no = errno;
        if (n > 0) return stopped(c) ? IO_CANCELLED : n;
        int err = SSL_get_error(c->ssl, n);
        if (stopped(c)) return IO_CANCELLED;
        if (err == SSL_ERROR_ZERO_RETURN) return 0;
        if (err != SSL_ERROR_WANT_READ && err != SSL_ERROR_WANT_WRITE) {
            if (err == SSL_ERROR_SYSCALL) capture_permission(c, error_no, "SSL_read");
            return IO_ERROR;
        }
        *writing = err == SSL_ERROR_WANT_WRITE;
    } else {
        n = (int)recv(c->fd, data, len, 0);
        int error_no = n < 0 ? errno : 0;
        if (stopped(c)) return IO_CANCELLED;
        if (n >= 0) return n;
        if (error_no == EINTR) return IO_RETRY;
        if (error_no != EAGAIN && error_no != EWOULDBLOCK) {
            capture_permission(c, error_no, "recv"); return IO_ERROR;
        }
    }
    return IO_TIMEOUT;
}
static int raw_read(connection_t* c, void* data, size_t len, int64_t deadline)
{
    for (;;) {
        int rc = check_io(c, deadline);
        if (rc) return rc;
        int writing = 0;
        int n = raw_read_now(c, data, len, &writing);
        if (n == IO_RETRY) continue;
        if (n != IO_TIMEOUT) return n;
        rc = wait_ready(c, writing, deadline);
        if (rc) return rc;
    }
}
static int raw_write_now(connection_t* c, const void* data, size_t len)
{
    size_t sent = 0;
    while (sent < len) {
        if (stopped(c)) return IO_CANCELLED;
        /* Continue positive short writes only within the existing catch-up budget.
         * Once any bytes escape, an incomplete control frame is a fatal write. */
        if (monotonic_ms() >= c->catchup_until) return sent ? IO_ERROR : IO_TIMEOUT;
        int n;
        if (c->ssl) {
            errno = 0;
            n = SSL_write(c->ssl, (const char*)data + sent, (int)(len - sent));
            int error_no = errno;
            if (n <= 0) {
                int err = SSL_get_error(c->ssl, n);
                if (err == SSL_ERROR_WANT_READ || err == SSL_ERROR_WANT_WRITE)
                    return sent ? IO_ERROR : IO_TIMEOUT;
                if (err == SSL_ERROR_SYSCALL) capture_permission(c, error_no, "SSL_write");
                return IO_ERROR;
            }
        } else {
            n = (int)send(c->fd, (const char*)data + sent, len - sent, MSG_NOSIGNAL);
            if (n < 0) {
                const int error_no = errno;
                if (error_no == EINTR || error_no == EAGAIN || error_no == EWOULDBLOCK)
                    return sent ? IO_ERROR : IO_TIMEOUT;
                capture_permission(c, error_no, "send"); return IO_ERROR;
            }
        }
        if (stopped(c)) return IO_CANCELLED;
        if (n <= 0) return IO_ERROR;
        sent += (size_t)n;
    }
    return 0;
}
static int64_t write_deadline(connection_t* c)
{
    int64_t deadline = monotonic_ms() + IO_TIMEOUT_MS;
    if (c->awaiting_pong && c->pong_deadline < deadline) deadline = c->pong_deadline;
    return deadline;
}
/* 数据帧的写期限：不受 pong 期限截断。大帧写入期间读不到 pong，截断会把慢上行误判为失活；
 * 真正失活由 heartbeat 在写入返回后判定。 */
static int64_t data_write_deadline(void)
{
    return monotonic_ms() + IO_TIMEOUT_MS;
}
static int send_frame_now(connection_t* c, int opcode, const void* payload, size_t len)
{
    if (len > MAX_SEND_MESSAGE || (opcode >= 8 && len > 125)) return IO_ERROR;
    unsigned char header[14], mask[4]; size_t hlen = 0;
    header[hlen++] = (unsigned char)(0x80 | opcode);
    if (len < 126) header[hlen++] = (unsigned char)(0x80 | len);
    else if (len <= 65535) {
        header[hlen++] = 0xfe;
        header[hlen++] = (unsigned char)(len >> 8); header[hlen++] = (unsigned char)len;
    } else {
        header[hlen++] = 0xff;
        for (int i = 7; i >= 0; i--) header[hlen++] = (unsigned char)((uint64_t)len >> (i * 8));
    }
    if (RAND_bytes(mask, sizeof(mask)) != 1) return IO_ERROR;
    memcpy(header + hlen, mask, 4); hlen += 4;
    unsigned char* frame = malloc(hlen + len);
    if (!frame) return IO_ERROR;
    memcpy(frame, header, hlen);
    for (size_t i = 0; i < len; i++) frame[hlen+i] = ((const unsigned char*)payload)[i] ^ mask[i&3];
    /* 数据帧：只要仍在写出就续期；控制帧维持原期限，保证 pong 超时判断不被拖长。 */
    int rc = opcode >= 8 && c->catchup_until ? raw_write_now(c, frame, hlen + len) :
        raw_write_all_progress(c, frame, hlen + len, opcode >= 8 ? write_deadline(c) : data_write_deadline(), opcode >= 8 ? 0 : IO_TIMEOUT_MS);
    free(frame);
    return rc;
}
static int queue_frame_locked(connection_t* c, int opcode, const void* data, size_t len)
{
    if (g_connection != c || c->stop || g_state != ST_OPEN) return -1;
    if (len > MAX_SEND_MESSAGE || g_outstanding > MAX_OUTBOX || len + 5 > MAX_OUTBOX - g_outstanding) {
        fail_locked(c, "发送队列溢出，连接已停止"); return -1;
    }
    if (buf_reserve(&g_outbox, len + 5)) {
        fail_locked(c, "发送队列内存不足"); return -1;
    }
    unsigned char* p = (unsigned char*)g_outbox.data + g_outbox.len;
    p[0] = (unsigned char)opcode;
    for (int i = 0; i < 4; i++) p[1+i] = (unsigned char)(len >> (8*i));
    if (len) memcpy(p+5, data, len);
    g_outbox.len += len + 5; g_outbox.data[g_outbox.len] = 0;
    g_outstanding += len + 5;
    return 0;
}
static int drain_outbox(connection_t* c)
{
    if (c->outgoing_offset >= c->outgoing.len) {
        free(c->outgoing.data); buf_init(&c->outgoing); c->outgoing_offset = 0;
        pthread_mutex_lock(&g_lock);
        c->outgoing = g_outbox; buf_init(&g_outbox);
        pthread_mutex_unlock(&g_lock);
    }
    int64_t started = monotonic_ms();
    int rc = 0, count = 0;
    while (c->outgoing_offset < c->outgoing.len) {
        size_t left = c->outgoing.len - c->outgoing_offset;
        if (left < 5) { rc = IO_ERROR; break; }
        unsigned char* p = (unsigned char*)c->outgoing.data + c->outgoing_offset;
        size_t n = (size_t)p[1] | ((size_t)p[2]<<8) | ((size_t)p[3]<<16) | ((size_t)p[4]<<24);
        if (n > left - 5) { rc = IO_ERROR; break; }
        rc = send_frame_now(c, p[0], p+5, n);
        if (rc) break;
        c->outgoing_offset += n + 5;
        pthread_mutex_lock(&g_lock);
        g_outstanding -= n + 5;
        pthread_mutex_unlock(&g_lock);
        /* Read between bounded write batches, especially while awaiting pong. */
        if (++count >= 8 || monotonic_ms() - started >= WAIT_SLICE_MS) break;
    }
    if (rc || c->outgoing_offset >= c->outgoing.len) {
        pthread_mutex_lock(&g_lock);
        g_outstanding -= c->outgoing.len - c->outgoing_offset;
        pthread_mutex_unlock(&g_lock);
        free(c->outgoing.data); buf_init(&c->outgoing); c->outgoing_offset = 0;
    }
    if (rc && rc != IO_CANCELLED) fail(c, "发送失败或超时，发送结果未知，连接已停止");
    return rc;
}

typedef struct { int tls; char host[256]; int port; char path[1024]; } ws_url_t;
static int parse_ws_url(const char* url, ws_url_t* u)
{
    memset(u, 0, sizeof(*u));
    const char* p = url;
    if (!p) return -1;
    if (!strncmp(p, "wss://", 6)) { u->tls = 1; p += 6; }
    else if (!strncmp(p, "ws://", 5)) p += 5;
    else return -1;
    const char* end = strchr(p, '/'); if (!end) end = p + strlen(p);
    const char* colon = memchr(p, ':', (size_t)(end-p));
    size_t n = (size_t)((colon ? colon : end)-p);
    if (!n || n >= sizeof(u->host) || (strchr(p, '\r') || strchr(p, '\n'))) return -1;
    memcpy(u->host, p, n); u->host[n] = 0;
    u->port = u->tls ? 443 : 80;
    if (colon) {
        char* q; long port = strtol(colon+1, &q, 10);
        if (q != end || port < 1 || port > 65535) return -1;
        u->port = (int)port;
    }
    if (*end && strlen(end) >= sizeof(u->path)) return -1;
    snprintf(u->path, sizeof(u->path), "%s", *end ? end : "/");
    return 0;
}

/* getaddrinfo on the device's glibc is a deferred cancellation point. Isolate it
 * from SSL/queues, and always cancel+join the resolver before returning. */
typedef struct {
    const char* host; char port[16]; struct addrinfo* addresses;
    int rc, error_no, done; pthread_mutex_t lock;
} resolver_t;
static void* resolve_worker(void* arg)
{
    resolver_t* r = arg; struct addrinfo hints;
    memset(&hints, 0, sizeof(hints)); hints.ai_family = AF_UNSPEC; hints.ai_socktype = SOCK_STREAM;
    int rc = getaddrinfo(r->host, r->port, &hints, &r->addresses);
    int error_no = rc == EAI_SYSTEM ? errno : 0;
    /* No cancellation points between publishing addresses and returning. */
    pthread_mutex_lock(&r->lock); r->rc = rc; r->error_no = error_no; r->done = 1; pthread_mutex_unlock(&r->lock);
    return NULL;
}
static int resolve_host(connection_t* c, const char* host, int port, struct addrinfo** addresses, int64_t deadline)
{
    resolver_t r; memset(&r, 0, sizeof(r)); r.host = host;
    snprintf(r.port, sizeof(r.port), "%d", port);
    pthread_mutex_init(&r.lock, NULL);
    pthread_t thread;
    if (pthread_create(&thread, NULL, resolve_worker, &r)) { pthread_mutex_destroy(&r.lock); return IO_ERROR; }
    int rc;
    for (;;) {
        pthread_mutex_lock(&r.lock); int done = r.done; pthread_mutex_unlock(&r.lock);
        if (done) { rc = r.rc ? IO_ERROR : 0; break; }
        rc = check_io(c, deadline);
        if (rc) { pthread_cancel(thread); break; }
        struct timespec pause = { 0, WAIT_SLICE_MS * 1000000L }; nanosleep(&pause, NULL);
    }
    pthread_join(thread, NULL);
    pthread_mutex_destroy(&r.lock);
    if (rc == IO_ERROR && r.rc == EAI_SYSTEM) capture_permission(c, r.error_no, "getaddrinfo");
    if (!rc) *addresses = r.addresses;
    else if (r.addresses) freeaddrinfo(r.addresses);
    return rc;
}
static int tcp_connect(connection_t* c, const char* host, int port)
{
    int64_t deadline = monotonic_ms() + CONNECT_TIMEOUT_MS;
    struct addrinfo* res = NULL;
    int rc = resolve_host(c, host, port, &res, deadline);
    if (rc) return rc;
    rc = IO_ERROR;
    for (struct addrinfo* ai = res; ai; ai = ai->ai_next) {
        rc = check_io(c, deadline); if (rc) break;
        /* 双栈主机上 AAAA 黑洞会吃掉整个总期限，后面的 IPv4 地址永远试不到：
         * 还有后备地址时，单个地址最多占 ADDRESS_TRY_MS，用尽再试下一个。 */
        int64_t attempt = deadline;
        if (ai->ai_next) {
            int64_t slice = monotonic_ms() + ADDRESS_TRY_MS;
            if (slice < attempt) attempt = slice;
        }
        c->fd = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
        if (c->fd < 0) { rc = IO_ERROR; if (capture_permission(c, errno, "socket")) break; continue; }
        int flags = fcntl(c->fd, F_GETFL, 0);
        if (flags < 0 || fcntl(c->fd, F_SETFL, flags | O_NONBLOCK) < 0) {
            capture_permission(c, errno, "fcntl"); rc = IO_ERROR;
        }
        else {
            rc = connect(c->fd, ai->ai_addr, ai->ai_addrlen);
            if (rc < 0 && (errno == EINPROGRESS || errno == EINTR)) {
                rc = wait_ready(c, 1, attempt);
                if (!rc) {
                    int error = 0; socklen_t n = sizeof(error);
                    if (getsockopt(c->fd, SOL_SOCKET, SO_ERROR, &error, &n)) {
                        capture_permission(c, errno, "getsockopt"); rc = IO_ERROR;
                    } else if (error) { capture_permission(c, error, "connect"); rc = IO_ERROR; }
                }
            } else if (rc) { capture_permission(c, errno, "connect"); rc = IO_ERROR; }
        }
        if (!rc) {
            int one = 1; setsockopt(c->fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one)); break;
        }
        close(c->fd); c->fd = -1;
        if (c->error_no || rc == IO_CANCELLED) break;
        if (rc == IO_TIMEOUT && monotonic_ms() >= deadline) break; /* 总期限用尽才放弃 */
    }
    freeaddrinfo(res); return rc;
}
static int tls_connect(connection_t* c, const char* host, int64_t deadline)
{
    c->ssl_ctx = SSL_CTX_new(TLS_client_method());
    if (!c->ssl_ctx) return IO_ERROR;
    SSL_CTX_set_min_proto_version(c->ssl_ctx, TLS1_2_VERSION);
    SSL_CTX_set_verify(c->ssl_ctx, SSL_VERIFY_PEER, NULL);
    if (!SSL_CTX_load_verify_locations(c->ssl_ctx, "/etc/ssl/certs/ca-certificates.crt", NULL) &&
        !SSL_CTX_set_default_verify_paths(c->ssl_ctx)) return IO_ERROR;
    c->ssl = SSL_new(c->ssl_ctx);
    if (!c->ssl || !SSL_set_fd(c->ssl, c->fd)) return IO_ERROR;
    int ip = strchr(host, ':') != NULL || strspn(host, "0123456789.") == strlen(host);
    if (ip) {
        if (!X509_VERIFY_PARAM_set1_ip_asc(SSL_get0_param(c->ssl), host)) return IO_ERROR;
    } else if (!SSL_set1_host(c->ssl, host) || !SSL_set_tlsext_host_name(c->ssl, host)) return IO_ERROR;
    for (;;) {
        int rc = check_io(c, deadline); if (rc) return rc;
        errno = 0;
        int n = SSL_connect(c->ssl);
        int error_no = errno;
        if (n == 1) return SSL_get_verify_result(c->ssl) == X509_V_OK ? 0 : IO_ERROR;
        int err = SSL_get_error(c->ssl, n);
        if (err != SSL_ERROR_WANT_READ && err != SSL_ERROR_WANT_WRITE) {
            if (err == SSL_ERROR_SYSCALL) capture_permission(c, error_no, "SSL_connect");
            return IO_ERROR;
        }
        rc = wait_ready(c, err == SSL_ERROR_WANT_WRITE, deadline); if (rc) return rc;
    }
}
static int base64_encode(const unsigned char* in, size_t len, char* out, size_t cap)
{
    if (len > INT_MAX || cap < 4 * ((len+2)/3) + 1) return -1;
    int n = EVP_EncodeBlock((unsigned char*)out, in, (int)len);
    if (n <= 0) return -1;
    out[n] = 0; return n;
}
static int ascii_equal(const char* a, size_t n, const char* b)
{
    if (strlen(b) != n) return 0;
    for (size_t i = 0; i < n; i++) {
        unsigned char x = (unsigned char)a[i], y = (unsigned char)b[i];
        if (x >= 'A' && x <= 'Z') x += 'a' - 'A';
        if (y >= 'A' && y <= 'Z') y += 'a' - 'A';
        if (x != y) return 0;
    }
    return 1;
}
static int header_has_token(const char* value, size_t n, const char* token)
{
    size_t off = 0;
    while (off < n) {
        size_t end = off;
        while (end < n && value[end] != ',') end++;
        size_t start = off, stop = end;
        while (start < stop && (value[start] == ' ' || value[start] == '\t')) start++;
        while (stop > start && (value[stop-1] == ' ' || value[stop-1] == '\t')) stop--;
        if (ascii_equal(value+start, stop-start, token)) return 1;
        off = end + 1;
    }
    return 0;
}
static int valid_upgrade_response(const char* response, size_t n, const char* expect)
{
    if (n < 16 || (strncmp(response, "HTTP/1.1 101 ", 13) && strncmp(response, "HTTP/1.0 101 ", 13))) return 0;
    const char* limit = response+n;
    const char* line = strstr(response, "\r\n");
    if (!line || line >= limit) return 0;
    line += 2;
    int accept = 0, upgrade = 0, connection = 0;
    while (line < limit && *line != '\r') {
        const char* end = strstr(line, "\r\n");
        if (!end || end >= limit) return 0;
        const char* colon = memchr(line, ':', (size_t)(end-line));
        if (!colon || colon == line || *line == ' ' || *line == '\t') return 0;
        const char* value = colon+1;
        while (value < end && (*value == ' ' || *value == '\t')) value++;
        const char* stop = end;
        while (stop > value && (stop[-1] == ' ' || stop[-1] == '\t')) stop--;
        size_t key_len = (size_t)(colon-line), value_len = (size_t)(stop-value);
        if (ascii_equal(line, key_len, "sec-websocket-accept")) {
            if (accept || value_len != strlen(expect) || memcmp(value, expect, value_len)) return 0;
            accept = 1;
        } else if (ascii_equal(line, key_len, "upgrade")) {
            if (!header_has_token(value, value_len, "websocket")) return 0;
            upgrade = 1;
        } else if (ascii_equal(line, key_len, "connection")) {
            if (header_has_token(value, value_len, "upgrade")) connection = 1;
        }
        line = end+2;
    }
    return accept && upgrade && connection && line+2 == limit;
}
static int ws_handshake(connection_t* c, buffer_t* inbuf)
{
    ws_url_t u;
    if (parse_ws_url(c->url, &u)) return fail(c, "WebSocket 地址格式错误");
    int rc = tcp_connect(c, u.host, u.port);
    if (rc) { if (rc != IO_CANCELLED) fail(c, "TCP/DNS 连接失败或超时"); return rc; }
    if (u.tls) {
        rc = tls_connect(c, u.host, monotonic_ms() + HANDSHAKE_TIMEOUT_MS);
        if (rc) {
            if (rc == IO_TIMEOUT) fail(c, "TLS 握手超时");
            else if (rc != IO_CANCELLED) {
                const int invalid_cert = c->ssl && SSL_get_verify_result(c->ssl) != X509_V_OK;
                fail(c, invalid_cert ? "TLS 证书校验失败，请检查证书与设备时间" : "TLS 握手失败");
            }
            return rc;
        }
    }
    unsigned char key_raw[16], digest[SHA_DIGEST_LENGTH]; char key[64], expect[64], concat[160];
    if (RAND_bytes(key_raw, sizeof(key_raw)) != 1 || base64_encode(key_raw, sizeof(key_raw), key, sizeof(key)) < 0)
        return fail(c, "握手随机数生成失败");
    snprintf(concat, sizeof(concat), "%s%s", key, WS_GUID);
    SHA1((const unsigned char*)concat, strlen(concat), digest);
    if (base64_encode(digest, sizeof(digest), expect, sizeof(expect)) < 0) return fail(c, "握手校验生成失败");
    buffer_t req; buf_init(&req); char line[1400];
    snprintf(line, sizeof(line), "GET %s HTTP/1.1\r\nHost: %s:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\nUser-Agent: dictpen-lib/penws\r\n", u.path, u.host, u.port, key);
    int bad = buf_append_str(&req, line);
    if (c->token && c->token[0]) {
        bad |= buf_append_str(&req, "Authorization: Bearer "); bad |= buf_append_str(&req, c->token); bad |= buf_append_str(&req, "\r\n");
    }
    if (c->headers && c->headers[0]) {
        bad |= buf_append_str(&req, c->headers);
        size_t n = strlen(c->headers);
        if (n < 2 || strcmp(c->headers+n-2, "\r\n")) bad |= buf_append_str(&req, "\r\n");
    }
    bad |= buf_append_str(&req, "\r\n");
    if (bad || req.len > MAX_HEADER) { free(req.data); return fail(c, "握手请求过大或内存不足"); }
    int64_t deadline = monotonic_ms() + HANDSHAKE_TIMEOUT_MS;
    rc = raw_write_all(c, req.data, req.len, deadline); free(req.data);
    if (rc) { if (rc != IO_CANCELLED) fail(c, "HTTP 握手写入失败或超时"); return rc; }
    buffer_t resp; buf_init(&resp);
    for (;;) {
        char tmp[2048]; int n = raw_read(c, tmp, sizeof(tmp), deadline);
        if (n <= 0) {
            free(resp.data); if (n != IO_CANCELLED) fail(c, "HTTP 握手读取失败或超时"); return n ? n : IO_ERROR;
        }
        if (buf_append(&resp, tmp, (size_t)n)) { free(resp.data); return fail(c, "握手响应内存不足"); }
        char* sep = strstr(resp.data, "\r\n\r\n");
        size_t end = sep ? (size_t)(sep-resp.data)+4 : 0;
        if ((end && end > MAX_HEADER) || (!end && resp.len > MAX_HEADER)) {
            free(resp.data); return fail(c, "握手响应头过大");
        }
        if (!end) continue;
        char save = resp.data[end]; resp.data[end] = 0;
        int valid = valid_upgrade_response(resp.data, end, expect);
        resp.data[end] = save;
        if (!valid) { free(resp.data); return fail(c, "WebSocket 握手被拒绝或校验失败"); }
        rc = buf_append(inbuf, resp.data+end, resp.len-end); free(resp.data);
        return rc ? fail(c, "接收缓冲区内存不足") : 0;
    }
}

/* Only called on the owning worker, never from close/connect/destructor. */
static void close_socket(connection_t* c)
{
    if (c->ssl) { SSL_free(c->ssl); c->ssl = NULL; } /* no blocking SSL_shutdown on broken links */
    if (c->ssl_ctx) { SSL_CTX_free(c->ssl_ctx); c->ssl_ctx = NULL; }
    if (c->fd >= 0) { close(c->fd); c->fd = -1; }
}
static int handle_frame(connection_t* c, int opcode, const char* payload, size_t len)
{
    if (opcode == 1 || opcode == 2) {
        return push_event_parts(c, "msg ", payload, len);
    }
    if (opcode == 8) {
        if (len == 1) return fail(c, "非法关闭帧");
        int rc = send_frame_now(c, 8, payload, len);
        if (rc) { if (rc != IO_CANCELLED) fail(c, "关闭帧发送失败"); return rc; }
        char event[40]; unsigned code = len >= 2 ? ((unsigned char)payload[0]<<8)|(unsigned char)payload[1] : 1005;
        snprintf(event, sizeof(event), "close %u", code);
        if (push_event(c, event)) return -1;
        pthread_mutex_lock(&g_lock);
        if (g_connection == c && !c->stop) set_state_locked(ST_CLOSED, "服务端关闭了连接");
        pthread_mutex_unlock(&g_lock); c->peer_closed = 1; return 0;
    }
    if (opcode == 9) {
        int rc = send_frame_now(c, 10, payload, len);
        if (rc && rc != IO_CANCELLED) fail(c, "Pong 发送失败或超时");
        return rc;
    }
    if (opcode == 10 && c->awaiting_pong && len == sizeof(c->ping_payload) && !memcmp(payload, c->ping_payload, len)) {
        c->awaiting_pong = 0; c->next_ping = monotonic_ms() + c->ping_ms;
    }
    return 0;
}
static void count_data_rx(connection_t* c, size_t n)
{
    if (!n) return;
    /* Fresh application payload is inbound progress: move the silence
     * deadline with it. Invalid/empty control frames never enter here. */
    if (c->awaiting_pong) c->pong_deadline = monotonic_ms() + PONG_TIMEOUT_MS;
    pthread_mutex_lock(&g_lock);
    if (g_connection == c && !c->stop) g_data_rx_bytes += n;
    pthread_mutex_unlock(&g_lock);
}
static int parse_frames_budget(connection_t* c, buffer_t* in, buffer_t* msg, int* msg_opcode, unsigned* budget)
{
    size_t off = 0;
    while (in->len - off >= 2 && (!budget || *budget)) {
        if (stopped(c)) return IO_CANCELLED;
        if (c->catchup_until && monotonic_ms() >= c->catchup_until) break;
        const unsigned char* p = (const unsigned char*)in->data+off;
        int fin = !!(p[0]&0x80), opcode = p[0]&15;
        if ((p[0]&0x70) || (p[1]&0x80) || !(opcode == 0 || opcode == 1 || opcode == 2 || opcode == 8 || opcode == 9 || opcode == 10))
            return fail(c, "非法 WebSocket 帧头");
        uint64_t len = p[1]&127; size_t pos = 2, left = in->len-off;
        if (opcode >= 8 && (!fin || len > 125)) return fail(c, "非法控制帧");
        if (len == 126) {
            if (left < 4) break;
            len = ((unsigned)p[2]<<8)|p[3]; pos = 4;
            if (len < 126) return fail(c, "非规范帧长度");
        } else if (len == 127) {
            if (left < 10) break;
            if (p[2]&0x80) return fail(c, "非法 64 位帧长度");
            len = 0; for (int i=0;i<8;i++) len = (len<<8)|p[2+i]; pos = 10;
            if (len < 65536) return fail(c, "非规范帧长度");
        }
        if (len > MAX_MESSAGE) return fail(c, "WebSocket 帧超过上限");
        if (opcode == 0 && !*msg_opcode) return fail(c, "没有起始帧的续帧");
        if ((opcode == 1 || opcode == 2) && *msg_opcode) return fail(c, "分片消息尚未结束");
        if (opcode == 0 && len > MAX_MESSAGE - msg->len) return fail(c, "分片消息超过上限");
        if (len > left-pos) {
            /* 未收齐的业务帧也按已到达的载荷字节计入进展；控制帧不计。 */
            if (opcode < 8) {
                const size_t available = left - pos;
                const size_t already = c->partial_data_counted;
                if (available > already) {
                    count_data_rx(c, available - already);
                }
                c->partial_data_counted = available;
            } else c->partial_data_counted = 0;
            break;
        }
        if (opcode < 8) {
            const size_t already = c->partial_data_counted;
            const size_t fresh = (size_t)len > already ? (size_t)len - already : 0;
            c->partial_data_counted = 0;
            if (fresh) {
                count_data_rx(c, fresh);
            }
        } else c->partial_data_counted = 0;
        if (budget) (*budget)--;
        c->frames_since_ping++;
        const char* payload = (const char*)p+pos; int rc;
        if (opcode == 0 || ((opcode == 1 || opcode == 2) && !fin)) {
            if (buf_append(msg, payload, (size_t)len)) return fail(c, "分片缓冲区内存不足");
            if (opcode) *msg_opcode = opcode;
            rc = fin ? handle_frame(c, *msg_opcode, msg->data ? msg->data : "", msg->len) : 0;
            if (fin) { buf_consume(msg, msg->len); *msg_opcode = 0; }
        } else rc = handle_frame(c, opcode, payload, (size_t)len);
        if (rc) return rc;
        off += pos+(size_t)len;
        if (c->peer_closed) break;
    }
    buf_consume(in, off); return 0;
}
static int parse_frames(connection_t* c, buffer_t* in, buffer_t* msg, int* msg_opcode)
{
    return parse_frames_budget(c, in, msg, msg_opcode, NULL);
}
static int append_received(connection_t* c, buffer_t* in, const char* data, size_t len)
{
    if (len > MAX_MESSAGE + 14 - in->len || buf_append(in, data, len))
        return fail(c, "接收缓冲区超过上限或内存不足");
    c->bytes_since_ping += len;
    return 0;
}
/* Only the owning worker calls this, with the socket already O_NONBLOCK.
 * Include existing buffered frames in the budget; never select/wait or renew the ping. */
static int drain_received_pong(connection_t* c, buffer_t* in, buffer_t* msg, int* opcode, int64_t* partial_deadline)
{
    const uint64_t frames_before = c->frames_since_ping;
    unsigned reads = 0;
    size_t bytes = 0;
    int rc = 0;
    c->catchup_until = monotonic_ms() + PONG_DRAIN_MS;
    while (!c->peer_closed) {
        if (stopped(c)) { rc = IO_CANCELLED; break; }
        if (monotonic_ms() >= c->catchup_until) break;
        rc = parse_frames(c, in, msg, opcode);
        if (rc || c->peer_closed || !c->awaiting_pong) break;
        if (reads >= PONG_DRAIN_READS || bytes >= PONG_DRAIN_BYTES) break;
        char tmp[8192]; size_t cap = sizeof(tmp);
        if (cap > PONG_DRAIN_BYTES - bytes) cap = PONG_DRAIN_BYTES - bytes;
        int writing = 0;
        int n = raw_read_now(c, tmp, cap, &writing); reads++;
        if (n == IO_RETRY) continue;
        if (n == IO_TIMEOUT) break;
        if (n == IO_CANCELLED) { rc = n; break; }
        if (n <= 0) { rc = fail(c, "连接读取失败或对端断开"); break; }
        *partial_deadline = 0;
        bytes += (size_t)n;
        rc = append_received(c, in, tmp, (size_t)n);
        if (rc) break;
    }
    c->drain_reads = reads;
    c->drain_frames = (unsigned)(c->frames_since_ping - frames_before);
    c->drain_bytes = bytes;
    /* capHit: reads=1, bytes=2, time=4. Frame count is diagnostic only; time and
     * byte caps bound catch-up work while still reaching buffered data/Pong. */
    c->drain_cap_hit = (reads >= PONG_DRAIN_READS ? 1u : 0u) | (bytes >= PONG_DRAIN_BYTES ? 2u : 0u) |
        (monotonic_ms() >= c->catchup_until ? 4u : 0u);
    c->catchup_until = 0;
    return rc;
}
static int recover_after_stall(connection_t* c, int64_t now)
{
    /* 心跳线程自己应该每 WAIT_SLICE_MS 醒一次；长暂停期间没有读 socket，
     * 旧 pong 期限不能证明对端失活。解析控制帧前也必须恢复，避免其回包沿用旧期限。 */
    if (!c->last_beat || now - c->last_beat <= HEARTBEAT_STALL_MS) return 0;
    c->awaiting_pong = 0;
    c->next_ping = now; /* 醒来立刻探一次，真死链仍由新的 ping 期限判断。 */
    c->pong_deadline = 0;
    /* last_beat 只由 heartbeat 推进；解析前的检查不能掩盖随后处理/发送中的停顿。 */
    return 1;
}
static int heartbeat(connection_t* c)
{
    int64_t now = monotonic_ms();
    c->last_beat_gap = c->last_beat ? now - c->last_beat : 0;
    recover_after_stall(c, now);
    c->last_beat = now;
    if (c->awaiting_pong) {
        if (now >= c->pong_deadline) {
            /* Owning worker only; SSL_pending neither waits nor decides liveness. */
            const int pending = c->ssl ? SSL_pending(c->ssl) : 0;
            char detail[480];
            snprintf(detail, sizeof(detail), "Pong 超时，连接已失活 bytesSincePing=%llu framesSincePing=%llu lastBeatGap=%lld inBuffered=%zu SSL_pending=%d drainReads=%u drainFrames=%u drainBytes=%zu capHit=%u",
                     (unsigned long long)c->bytes_since_ping, (unsigned long long)c->frames_since_ping,
                     (long long)c->last_beat_gap, c->in_buffered, pending,
                     c->drain_reads, c->drain_frames, c->drain_bytes, c->drain_cap_hit);
            return fail(c, detail);
        }
    } else if (now >= c->next_ping) {
        c->bytes_since_ping = 0; c->frames_since_ping = 0;
        c->drain_reads = c->drain_frames = c->drain_cap_hit = 0; c->drain_bytes = 0;
        uint64_t seq = ++c->ping_seq;
        for (int i=0;i<8;i++) c->ping_payload[i] = (unsigned char)(seq>>(i*8));
        c->pong_deadline = now + PONG_TIMEOUT_MS; c->awaiting_pong = 1;
        int rc = send_frame_now(c, 9, c->ping_payload, sizeof(c->ping_payload));
        if (rc) { if (rc != IO_CANCELLED) fail(c, "Ping 发送失败或超时"); return rc; }
    }
    return 0;
}
/* OpenSSL 的 socket BIO 用 write(2)，对端 RST 后写入会触发 SIGPIPE，默认终止整个宿主。
 * 明文路径已用 MSG_NOSIGNAL；这里让 worker 线程屏蔽该信号，两条路径都不再致命。 */
static void block_sigpipe(void)
{
#ifndef PENWS_TEST
    sigset_t set;
    sigemptyset(&set); sigaddset(&set, SIGPIPE);
    pthread_sigmask(SIG_BLOCK, &set, NULL);
#endif
}
/* TCP retains its old source address across DHCP changes. Only retire it if
 * the same interface has a stable replacement and the old address is gone.
 * No interface names or IP addresses leave the worker. */
typedef struct {
    uint32_t source, candidate;
    char name[IFNAMSIZ];
    int64_t next_check;
} address_watch_t;

static int source_changed(int fd, address_watch_t* watch, int64_t now)
{
    if (now < watch->next_check) return 0;
    watch->next_check = now + 3000;
    uint32_t previous = watch->candidate;
    watch->candidate = 0;
    if (!watch->source) {
        struct sockaddr_storage local;
        socklen_t size = sizeof(local);
        if (getsockname(fd, (struct sockaddr*)&local, &size) || size != sizeof(struct sockaddr_in) ||
            local.ss_family != AF_INET) {
            watch->next_check = INT64_MAX; /* Unsupported: use the normal heartbeat path. */
            return 0;
        }
        struct sockaddr_in v4;
        memcpy(&v4, &local, sizeof(v4));
        watch->source = v4.sin_addr.s_addr;
    }
    struct ifreq entries[16];
    struct ifconf list = {0};
    list.ifc_req = entries;
    list.ifc_len = sizeof(entries);
    if (ioctl(fd, SIOCGIFCONF, &list) || list.ifc_len <= 0 ||
        (size_t)list.ifc_len >= sizeof(entries) || list.ifc_len % sizeof(entries[0])) return 0;
    uint32_t replacement = 0;
    for (size_t i = 0; i < (size_t)list.ifc_len / sizeof(entries[0]); ++i) {
        const struct ifreq* item = &entries[i];
        struct sockaddr_in ip;
        memcpy(&ip, &item->ifr_addr, sizeof(ip));
        if (ip.sin_family != AF_INET || !ip.sin_addr.s_addr) continue;
        if (ip.sin_addr.s_addr == watch->source) {
            memcpy(watch->name, item->ifr_name, sizeof(watch->name));
            return 0;
        }
        if (watch->name[0] && !strncmp(watch->name, item->ifr_name, IFNAMSIZ))
            replacement = ip.sin_addr.s_addr;
    }
    watch->candidate = replacement;
    return replacement && previous == replacement;
}

static void* ws_worker(void* arg)
{
    connection_t* c = arg;
    block_sigpipe();
    buffer_t in, msg; buf_init(&in); buf_init(&msg); int opcode = 0;
    if (ws_handshake(c, &in) || stopped(c)) goto done;
    pthread_mutex_lock(&g_lock);
    if (g_connection == c && !c->stop) {
        set_state_locked(ST_OPEN, "已连接");
        g_ever_opened = 1;
    }
    pthread_mutex_unlock(&g_lock);
    if (push_event(c, "open")) goto done;
    c->next_ping = monotonic_ms() + c->ping_ms;
    address_watch_t address = {0};
    int64_t partial_deadline = 0;
    while (!stopped(c) && !c->peer_closed) {
        if (source_changed(c->fd, &address, monotonic_ms())) {
            fail(c, "本地网络地址已变化"); break;
        }
        if (recover_after_stall(c, monotonic_ms())) partial_deadline = 0;
        int drained_at_deadline = 0;
        if (c->awaiting_pong && monotonic_ms() >= c->pong_deadline) {
            drained_at_deadline = 1;
            if (drain_received_pong(c, &in, &msg, &opcode, &partial_deadline)) break;
        } else if (parse_frames(c, &in, &msg, &opcode)) break;
        c->in_buffered = in.len + msg.len;
        /* parse_frames may consume time and cross pong_deadline; check the
         * socket once more before heartbeat can fail a Pong already readable. */
        if (!drained_at_deadline && c->awaiting_pong && monotonic_ms() >= c->pong_deadline &&
            drain_received_pong(c, &in, &msg, &opcode, &partial_deadline)) break;
        if (c->peer_closed || heartbeat(c) || drain_outbox(c)) break;
        if (in.len || opcode) {
            if (!partial_deadline) partial_deadline = monotonic_ms() + PONG_TIMEOUT_MS;
            if (monotonic_ms() >= partial_deadline) { fail(c, "帧接收超时"); break; }
        } else partial_deadline = 0;
        int64_t deadline = monotonic_ms() + WAIT_SLICE_MS;
        if (c->awaiting_pong && c->pong_deadline < deadline) deadline = c->pong_deadline;
        char tmp[8192]; int n = raw_read(c, tmp, sizeof(tmp), deadline);
        if (n == IO_TIMEOUT) continue;
        if (n == IO_CANCELLED) break;
        if (n <= 0) { fail(c, "连接读取失败或对端断开"); break; }
        partial_deadline = 0; /* 收到数据即视为有进展：大帧在慢链路上不应因整帧耗时被判超时 */
        if (append_received(c, &in, tmp, (size_t)n)) break;
    }
done:
    free(in.data); free(msg.data);
    free(c->outgoing.data); buf_init(&c->outgoing); c->outgoing_offset = 0;
    close_socket(c);
    pthread_mutex_lock(&g_lock);
    if (g_connection == c) {
        if (g_state == ST_OPEN || g_state == ST_CONNECTING) set_state_locked(ST_CLOSED, "连接已断开");
        buf_consume(&g_outbox, g_outbox.len); g_outstanding = 0;
    }
    c->done = 1;
    pthread_mutex_unlock(&g_lock);
    return NULL;
}
static void free_connection(connection_t* c)
{
    if (c) { free(c->url); free(c->token); free(c->headers); free(c); }
}
/* g_lifecycle held. A failed join must never permit resource reuse. */
static int stop_and_join(void)
{
    pthread_mutex_lock(&g_lock);
    connection_t* old = g_connection;
    if (old) old->stop = 1;
    pthread_mutex_unlock(&g_lock);
    if (g_joinable && pthread_join(g_thread, NULL)) return -1;
    g_joinable = 0;
    pthread_mutex_lock(&g_lock); g_connection = NULL; pthread_mutex_unlock(&g_lock);
    free_connection(old);
    return 0;
}
static int start_connection(const char* url, const char* token, const char* headers, int ping)
{
    connection_t* c = calloc(1, sizeof(*c));
    if (!c) return -1;
    c->fd = -1; c->ping_ms = ping >= 5000 ? ping : 20000;
    c->url = strdup(url); c->token = strdup(token ? token : ""); c->headers = strdup(headers ? headers : "");
    if (!c->url || !c->token || !c->headers) { free_connection(c); return -1; }
    pthread_mutex_lock(&g_lifecycle);
    pthread_mutex_lock(&g_lock);
    int busy = g_connection && !g_connection->done;
    if (g_connection) {
        g_connection->stop = 1;
        if (busy && g_state != ST_ERROR) set_state_locked(ST_CLOSED, "等待旧连接退出");
    }
    pthread_mutex_unlock(&g_lock);
    /* Never block the shared JS thread waiting for DNS/TLS. Caller retries.
     * 1=started, 0=old worker still exiting, -1=not started due to failure. */
    if (busy) { pthread_mutex_unlock(&g_lifecycle); free_connection(c); return 0; }
    if (stop_and_join()) { pthread_mutex_unlock(&g_lifecycle); free_connection(c); return -1; }
    pthread_mutex_lock(&g_lock);
    g_connection = c; g_failure_event[0] = 0; g_error_no = 0; g_error_op[0] = 0;
    g_data_rx_bytes = 0;
    g_ever_opened = 0;
    buf_consume(&g_inbox, g_inbox.len); buf_consume(&g_outbox, g_outbox.len); g_outstanding = 0;
    set_state_locked(ST_CONNECTING, "正在连接");
    int rc = pthread_create(&g_thread, NULL, ws_worker, c);
    if (rc) fail_locked(c, "网络线程创建失败");
    else g_joinable = 1;
    pthread_mutex_unlock(&g_lock);
    if (rc) { pthread_mutex_lock(&g_lock); g_connection = NULL; pthread_mutex_unlock(&g_lock); free_connection(c); }
    pthread_mutex_unlock(&g_lifecycle); return rc ? -1 : 1;
}
static void request_close(void)
{
    pthread_mutex_lock(&g_lock);
    if (g_connection) g_connection->stop = 1;
    set_state_locked(ST_CLOSED, "已关闭");
    pthread_mutex_unlock(&g_lock);
}
__attribute__((destructor)) static void penws_destroy(void)
{
    pthread_mutex_lock(&g_lifecycle);
    if (!stop_and_join()) {
        free(g_inbox.data); buf_init(&g_inbox); free(g_outbox.data); buf_init(&g_outbox);
    }
    pthread_mutex_unlock(&g_lifecycle);
}

/* ---------------- JS 绑定 ---------------- */
#ifndef PENWS_TEST
static JSValue js_connect(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv)
{
    (void)this_val;
    if (argc < 1) return JS_ThrowTypeError(ctx, "connect(options) 需要一个参数");
    JSValue u = JS_GetPropertyStr(ctx, argv[0], "url");
    JSValue t = JS_GetPropertyStr(ctx, argv[0], "token");
    JSValue h = JS_GetPropertyStr(ctx, argv[0], "headersRaw");
    JSValue p = JS_GetPropertyStr(ctx, argv[0], "pingInterval");
    const char* url = JS_IsString(u) ? JS_ToCString(ctx, u) : NULL;
    const char* token = JS_IsString(t) ? JS_ToCString(ctx, t) : NULL;
    const char* headers = JS_IsString(h) ? JS_ToCString(ctx, h) : NULL;
    int32_t ping = 20000; if (JS_IsNumber(p)) JS_ToInt32(ctx, &ping, p);
    int valid = url && url[0];
    int rc = valid ? start_connection(url, token, headers, ping) : -1;
    if (url) JS_FreeCString(ctx, url);
    if (token) JS_FreeCString(ctx, token);
    if (headers) JS_FreeCString(ctx, headers);
    JS_FreeValue(ctx, u); JS_FreeValue(ctx, t); JS_FreeValue(ctx, h); JS_FreeValue(ctx, p);
    if (!valid) return JS_ThrowTypeError(ctx, "缺少 url");
    if (rc < 0) return JS_ThrowInternalError(ctx, "连接资源分配、线程启动或回收失败");
    return JS_NewBool(ctx, rc == 1);
}
static JSValue js_send(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; if (argc < 1) return JS_NewBool(ctx, 0);
    size_t len; const char* text = JS_ToCStringLen(ctx, &len, argv[0]);
    if (!text) return JS_EXCEPTION;
    pthread_mutex_lock(&g_lock);
    int rc = g_connection ? queue_frame_locked(g_connection, 1, text, len) : -1;
    pthread_mutex_unlock(&g_lock);
    JS_FreeCString(ctx, text); return JS_NewBool(ctx, rc == 0);
}
static JSValue js_poll(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; (void)argc; (void)argv;
    pthread_mutex_lock(&g_lock);
    /* Failure is delivered separately, so allocation pressure cannot silently
     * clear the only indication of lost data. Preserve inbox on JS OOM. */
    JSValue out;
    if (g_failure_event[0]) {
        out = JS_NewString(ctx, g_failure_event);
        if (!JS_IsException(out)) g_failure_event[0] = 0;
    } else {
        out = JS_NewStringLen(ctx, g_inbox.data ? g_inbox.data : "", g_inbox.len);
        if (!JS_IsException(out)) buf_consume(&g_inbox, g_inbox.len);
    }
    pthread_mutex_unlock(&g_lock); return out;
}
static JSValue js_close(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)ctx; (void)self; (void)argc; (void)argv;
    request_close(); return JS_UNDEFINED;
}
static JSValue js_status(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; (void)argc; (void)argv;
    static const char* names[] = { "idle", "connecting", "open", "closed", "error" };
    pthread_mutex_lock(&g_lock); int st = g_state; pthread_mutex_unlock(&g_lock);
    return JS_NewString(ctx, names[st]);
}
static JSValue js_detail(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; (void)argc; (void)argv;
    pthread_mutex_lock(&g_lock); JSValue out = JS_NewString(ctx, g_detail); pthread_mutex_unlock(&g_lock);
    return out;
}
static JSValue js_rx_bytes(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; (void)argc; (void)argv;
    pthread_mutex_lock(&g_lock);
    int64_t bytes = (int64_t)g_data_rx_bytes;
    pthread_mutex_unlock(&g_lock);
    return JS_NewInt64(ctx, bytes);
}
static JSValue js_ever_opened(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; (void)argc; (void)argv;
    pthread_mutex_lock(&g_lock);
    int opened = g_ever_opened;
    pthread_mutex_unlock(&g_lock);
    return JS_NewBool(ctx, opened);
}

static void js_permission(JSContext* ctx, JSValue out, int error, const char* operation)
{
    const char* code = permission_code(error);
    if (!code) return;
    JS_SetPropertyStr(ctx, out, "code", JS_NewString(ctx, code));
    JS_SetPropertyStr(ctx, out, "errno", JS_NewInt32(ctx, error));
    JS_SetPropertyStr(ctx, out, "operation", JS_NewString(ctx, operation));
}
static JSValue js_error(JSContext* ctx, JSValueConst self, int argc, JSValueConst* argv)
{
    (void)self; (void)argc; (void)argv;
    pthread_mutex_lock(&g_lock);
    JSValue out = JS_NewObject(ctx);
    js_permission(ctx, out, g_error_no, g_error_op);
    pthread_mutex_unlock(&g_lock);
    return out;
}

/* ---------------- 0.1.2：二进制安全的 base64 文件读取 ----------------
 *
 * 框架的 fs.readFile 按 C 字符串语义返回内容：遇到第一个 '\0' 就截断，
 * 任何图片/文件都会被砍成几个字节（实测 3.6MB 的图只回来 11 字符），
 * 交给网关必然报错。这里在 C 层直接读整个文件并用 OpenSSL 编 base64。
 *
 * 返回值：成功 -> { ok: true, size: 字节数, b64: "base64..." }
 *         失败 -> { ok: false, error: "原因" }
 */
#define B64_READ_MAX (12 * 1024 * 1024)

static JSValue js_read_file_b64(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    JSValue out = JS_NewObject(ctx);
    const char* path = argc >= 1 ? JS_ToCString(ctx, argv[0]) : NULL;
    if (!path) {
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "缺少路径参数"));
        return out;
    }
    FILE* fp = fopen(path, "rb");
    if (!fp) {
        int saved_errno = errno;
        js_permission(ctx, out, saved_errno, "readFileB64");
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "文件打不开"));
        JS_FreeCString(ctx, path);
        return out;
    }
    fseek(fp, 0, SEEK_END);
    long size = ftell(fp);
    fseek(fp, 0, SEEK_SET);
    if (size <= 0) {
        fclose(fp);
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "文件为空或不可读"));
        JS_FreeCString(ctx, path);
        return out;
    }
    if (size > B64_READ_MAX) {
        fclose(fp);
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "文件超过 12MB"));
        JS_FreeCString(ctx, path);
        return out;
    }
    unsigned char* data = (unsigned char*)malloc((size_t)size);
    if (!data) {
        fclose(fp);
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "内存不足"));
        JS_FreeCString(ctx, path);
        return out;
    }
    size_t got = fread(data, 1, (size_t)size, fp);
    int saved_errno = ferror(fp) ? errno : 0;
    fclose(fp);
    if (got != (size_t)size) {
        js_permission(ctx, out, saved_errno, "readFileB64");
        free(data);
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "读取不完整"));
        JS_FreeCString(ctx, path);
        return out;
    }
    /* EVP_EncodeBlock 输出长度 = 4*(n+2)/3（含结尾 '\0'，这里只要 n 个有效字符） */
    size_t need = (size_t)((((size_t)got + 2) / 3 + 1) * 4) + 1;
    char* b64 = (char*)malloc(need);
    if (!b64) {
        free(data);
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "内存不足"));
        JS_FreeCString(ctx, path);
        return out;
    }
    int n = EVP_EncodeBlock((unsigned char*)b64, data, (int)got);
    free(data);
    if (n <= 0) {
        free(b64);
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "base64 编码失败"));
        JS_FreeCString(ctx, path);
        return out;
    }
    JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 1));
    JS_SetPropertyStr(ctx, out, "size", JS_NewInt64(ctx, (int64_t)got));
    JS_SetPropertyStr(ctx, out, "b64", JS_NewStringLen(ctx, b64, (size_t)n));
    free(b64);
    JS_FreeCString(ctx, path);
    return out;
}

#endif /* !PENWS_TEST */
#endif /* !PENWS_WRITE_TEST */

#ifndef PENWS_TEST
/* Base64 写入：先校验完整字节串，再在目标目录独占创建临时文件。 */
#define B64_WRITE_MAX (16 * 1024 * 1024)
#define B64_ENCODED_MAX (((B64_WRITE_MAX + 2) / 3) * 4)

static int penws_mkdir_p(const char* path)
{
    char tmp[512];
    size_t len = strlen(path);
    if (len == 0 || len >= sizeof(tmp)) return -1;
    memcpy(tmp, path, len + 1);
    for (size_t i = 1; i < len; i++) {
        if (tmp[i] == '/') {
            tmp[i] = '\0';
            mkdir(tmp, 0755);
            tmp[i] = '/';
        }
    }
    mkdir(tmp, 0755);
    return 0;
}

static const char* decode_file_b64(const char* b64, size_t blen, unsigned char** data, size_t* size)
{
    static const char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    /* Keep line-wrapped input compatible without allocating unbounded whitespace. */
    if (!blen || blen > B64_ENCODED_MAX * 2) return "base64 长度非法";
    unsigned char* compact = malloc(blen < B64_ENCODED_MAX ? blen : B64_ENCODED_MAX);
    if (!compact) return "内存不足";
    size_t clen = 0, pad = 0;
    unsigned last = 0;
    for (size_t i = 0; i < blen; i++) {
        unsigned char c = (unsigned char)b64[i];
        if (c == '\n' || c == '\r' || c == ' ' || c == '\t') continue;
        if (clen == B64_ENCODED_MAX) goto invalid;
        if (c == '=') {
            if (++pad > 2) goto invalid;
        } else {
            const char* digit = c ? strchr(alphabet, c) : NULL;
            if (pad || !digit) goto invalid;
            last = (unsigned)(digit - alphabet);
        }
        compact[clen++] = c;
    }
    /* RFC 4648: padding is terminal and unused bits of the last sextet are zero. */
    if (!clen || clen % 4 || (pad == 2 && (last & 15)) || (pad == 1 && (last & 3))) goto invalid;
    size_t decoded = clen / 4 * 3;
    if (decoded - pad > B64_WRITE_MAX) goto invalid;
    unsigned char* bytes = malloc(decoded);
    if (!bytes) {
        free(compact);
        return "内存不足";
    }
    int n = EVP_DecodeBlock(bytes, compact, (int)clen);
    free(compact);
    if (n != (int)decoded) {
        free(bytes);
        return "base64 解码失败";
    }
    *data = bytes;
    *size = decoded - pad;
    return NULL;
invalid:
    free(compact);
    return "base64 格式非法";
}

static int replace_file_bytes(const char* path, const unsigned char* bytes, size_t size)
{
    char tmp[512 + sizeof(".penws-XXXXXX")];
    const char* slash = strrchr(path, '/');
    size_t prefix = slash ? (size_t)(slash - path) + 1 : 0;
    memcpy(tmp, path, prefix);
    if (prefix > 1) {
        tmp[prefix - 1] = '\0';
        penws_mkdir_p(tmp);
        tmp[prefix - 1] = '/';
    }
    memcpy(tmp + prefix, ".penws-XXXXXX", sizeof(".penws-XXXXXX"));
    int fd = mkstemp(tmp);
    if (fd < 0) return errno;
    FILE* fp = fdopen(fd, "wb");
    int error = 0;
    if (!fp) {
        error = errno ? errno : EIO;
        close(fd);
    } else {
        if (fwrite(bytes, 1, size, fp) != size || fflush(fp)) error = errno ? errno : EIO;
        if (fclose(fp) && !error) error = errno ? errno : EIO;
    }
    if (!error && rename(tmp, path)) error = errno ? errno : EIO;
    if (error) unlink(tmp);
    return error;
}

static JSValue js_write_file_b64(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv)
{
    (void)this_val;
    JSValue out = JS_NewObject(ctx);
    size_t plen = 0, blen = 0, size = 0;
    const char* path = argc >= 1 ? JS_ToCStringLen(ctx, &plen, argv[0]) : NULL;
    const char* b64 = argc >= 2 ? JS_ToCStringLen(ctx, &blen, argv[1]) : NULL;
    unsigned char* bytes = NULL;
    const char* error = NULL;
    if (!path || !b64) error = "参数缺失";
    else if (!plen || plen >= 512 || memchr(path, '\0', plen) || path[plen - 1] == '/') error = "路径非法";
    else error = decode_file_b64(b64, blen, &bytes, &size);
    if (b64) JS_FreeCString(ctx, b64);
    if (!error) {
        int code = replace_file_bytes(path, bytes, size);
        if (code) {
            js_permission(ctx, out, code, "writeFileB64");
            error = "文件写入失败";
        }
    }
    free(bytes);
    if (path) JS_FreeCString(ctx, path);
    JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, !error));
    if (error) JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, error));
    else JS_SetPropertyStr(ctx, out, "size", JS_NewInt64(ctx, (int64_t)size));
    return out;
}

#ifndef PENWS_WRITE_TEST
static JSValue js_unlink_file(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv)
{
    (void)this_val;
    (void)argc;
    JSValue out = JS_NewObject(ctx);
    const char* path = argc >= 1 ? JS_ToCString(ctx, argv[0]) : NULL;
    if (!path) {
        JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, 0));
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "缺少路径参数"));
        return out;
    }
    int rc = unlink(path);
    int saved_errno = rc ? errno : 0;
    JS_SetPropertyStr(ctx, out, "ok", JS_NewBool(ctx, rc == 0 || saved_errno == ENOENT ? 1 : 0));
    if (rc != 0 && saved_errno != ENOENT) {
        js_permission(ctx, out, saved_errno, "unlinkFile");
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, "删除失败"));
    } else {
        JS_SetPropertyStr(ctx, out, "size", JS_NewInt64(ctx, 0));
    }
    JS_FreeCString(ctx, path);
    return out;
}

static int js_module_init(JSContext* ctx, JSModuleDef* m)
{
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "connect", JS_NewCFunction(ctx, js_connect, "connect", 1));
    JS_SetPropertyStr(ctx, obj, "send", JS_NewCFunction(ctx, js_send, "send", 1));
    JS_SetPropertyStr(ctx, obj, "poll", JS_NewCFunction(ctx, js_poll, "poll", 0));
    JS_SetPropertyStr(ctx, obj, "close", JS_NewCFunction(ctx, js_close, "close", 0));
    JS_SetPropertyStr(ctx, obj, "status", JS_NewCFunction(ctx, js_status, "status", 0));
    JS_SetPropertyStr(ctx, obj, "detail", JS_NewCFunction(ctx, js_detail, "detail", 0));
    JS_SetPropertyStr(ctx, obj, "rxBytes", JS_NewCFunction(ctx, js_rx_bytes, "rxBytes", 0));
    JS_SetPropertyStr(ctx, obj, "everOpened", JS_NewCFunction(ctx, js_ever_opened, "everOpened", 0));
    JS_SetPropertyStr(ctx, obj, "error", JS_NewCFunction(ctx, js_error, "error", 0));
    JS_SetPropertyStr(ctx, obj, "readFileB64", JS_NewCFunction(ctx, js_read_file_b64, "readFileB64", 1));
    JS_SetPropertyStr(ctx, obj, "writeFileB64", JS_NewCFunction(ctx, js_write_file_b64, "writeFileB64", 2));
    JS_SetPropertyStr(ctx, obj, "unlinkFile", JS_NewCFunction(ctx, js_unlink_file, "unlinkFile", 1));
    JS_SetModuleExport(ctx, m, "default", obj);
    return 0;
}

static JSModuleDef* penws_module_load(JSContext* ctx, const char* moduleName)
{
    if (strcmp(moduleName, "penws") != 0) return NULL;
    JSModuleDef* m = JS_NewCModule(ctx, moduleName, js_module_init);
    if (!m) return NULL;
    JS_AddModuleExport(ctx, m, "default");
    return m;
}

__attribute__((visibility("default"))) void custom_init_jsapis(void)
{
    registerCModuleLoader("penws", &penws_module_load);
}

#endif /* !PENWS_WRITE_TEST */
#endif /* !PENWS_TEST: JS bindings */
