/* Offline tests compile the real implementation in this translation unit.
 * Every network/TLS call is replaced; no DNS/socket/device activity occurs. */
#include <openssl/ssl.h>
static int test_SSL_pending(const SSL*);
#define SSL_pending test_SSL_pending
#define PENWS_TEST 1
#include "../../../features/miniapp-native/native/ws/penws.c"
#undef malloc
#undef calloc
#undef realloc
#undef strdup
#undef clock_gettime
#undef pthread_create
#undef pthread_join
#include <assert.h>
#include <stdatomic.h>

static atomic_int alloc_fail = -1, io_mode, tls_mode, ready_mode, resolver_block, handshake_variant, send_cost, slow_chunk, addr_count, hang_first, tls_success_at;
static atomic_llong fake_now, resolver_timeout_at;
static atomic_int fake_clock, socket_count, socket_closed, tls_created, tls_freed;
static atomic_int resolver_completed, resolver_cancelled;
static pthread_t ssl_owner, resolver_caller;
static connection_t* cancel_on_wait;
static int wait_direction;
static int verify_mode, ca_available = 1, cert_valid = 1, verified_host;
static char http_response[1024];
static atomic_int response_offset, create_fail, join_fail, threads_created, threads_joined, resolver_entered;
enum { WORKER_NONE, WORKER_RESUME_PING, WORKER_RESUME_CLOSE, WORKER_RESUME_PARTIAL, WORKER_STALL_PARTIAL, WORKER_STALL_PONG,
       WORKER_QUEUED_TLS_PONG, WORKER_SLOW_QUEUED_PONG, WORKER_SLOW_LIVE_PONG, WORKER_FLOOD_PONG, WORKER_STOP_DRAIN,
       WORKER_QUEUED_PING_PONG, WORKER_BLOCKED_CONTROL, WORKER_BUFFERED_FLOOD };
static int worker_case, worker_step, client_pings, client_pongs, client_closes;
static unsigned char worker_wire[32768];
static size_t worker_wire_len, worker_wire_offset;
static int worker_reads;
static int64_t worker_ping_at;
static int capture_control, block_after_control;
static unsigned char control_wire[256];
static size_t control_wire_len;
static void make_worker_wire(void) {
    if(worker_case==WORKER_BUFFERED_FLOOD) {
        for(size_t i=0;i<8192;i+=2){worker_wire[i]=0x8a;worker_wire[i+1]=0;}
        worker_wire_len=8192;return;
    }
    size_t payload=worker_case==WORKER_SLOW_QUEUED_PONG||worker_case==WORKER_SLOW_LIVE_PONG?12288:16384;
    worker_wire[0]=0x81;worker_wire[1]=126;worker_wire[2]=(unsigned char)(payload>>8);worker_wire[3]=(unsigned char)payload;
    memset(worker_wire+4,'x',payload);
    const char prefix[]="{\"post_type\":\"meta_event\",\"padding\":\"";
    memcpy(worker_wire+4,prefix,sizeof(prefix)-1);worker_wire[4+payload-2]='\"';worker_wire[4+payload-1]='}';
    worker_wire_len=4+payload;
    if(worker_case==WORKER_QUEUED_PING_PONG||worker_case==WORKER_BLOCKED_CONTROL) {
        worker_wire[worker_wire_len++]=0x89;worker_wire[worker_wire_len++]=0;
    }
    worker_wire[worker_wire_len++]=0x8a;worker_wire[worker_wire_len++]=8;
    memcpy(worker_wire+worker_wire_len,g_connection->ping_payload,8);worker_wire_len+=8;
}
static int test_SSL_pending(const SSL* ssl) {
    (void)ssl;
    if(worker_case==WORKER_SLOW_LIVE_PONG&&worker_reads>=10&&monotonic_ms()<worker_ping_at+40210)return 0;
    return (int)(worker_wire_len-worker_wire_offset);
}
static int test_pthread_create(pthread_t* thread,const pthread_attr_t* attr,void* (*fn)(void*),void* arg) {
    if(atomic_exchange(&create_fail,0))return EAGAIN;
    int rc=pthread_create(thread,attr,fn,arg);if(!rc)atomic_fetch_add(&threads_created,1);return rc;
}
static int test_pthread_join(pthread_t thread,void** result) {
    if(atomic_exchange(&join_fail,0))return EINVAL;
    int rc=pthread_join(thread,result);if(!rc)atomic_fetch_add(&threads_joined,1);return rc;
}
static int should_fail(void) { int n = atomic_load(&alloc_fail); return n >= 0 && atomic_fetch_sub(&alloc_fail, 1) == 0; }
static void* test_malloc(size_t n) { return should_fail() ? NULL : malloc(n); }
static void* test_calloc(size_t n, size_t m) { return should_fail() ? NULL : calloc(n,m); }
static void* test_realloc(void* p, size_t n) { return should_fail() ? NULL : realloc(p,n); }
static char* test_strdup(const char* p) { if (should_fail()) return NULL; size_t n=strlen(p)+1; char* s=malloc(n); if(s)memcpy(s,p,n);return s; }
static int test_clock_gettime(int clock, struct timespec* t) {
    if (!atomic_load(&fake_clock)) return clock_gettime(clock,t);
    long long n=atomic_load(&fake_now);t->tv_sec=n/1000;t->tv_nsec=(n%1000)*1000000;return 0;
}
static atomic_int hanging_attempts, socket_error, connect_error, sockopt_error, resolver_error, send_error, recv_error, ssl_errno;
static int test_socket(int a,int b,int c) { (void)a;(void)b;(void)c;atomic_fetch_add(&socket_count,1);if(atomic_load(&socket_error)){errno=atomic_load(&socket_error);return -1;}return 7; }
static int test_connect(int fd,const struct sockaddr* a,size_t n) {
    (void)fd;(void)a;(void)n;
    if(atomic_load(&connect_error)){errno=atomic_load(&connect_error);return -1;}
    if(atomic_load(&hang_first)&&atomic_fetch_add(&hanging_attempts,1)==0){atomic_store(&ready_mode,0);errno=EINPROGRESS;return -1;}
    if(atomic_load(&hang_first)){atomic_store(&ready_mode,1);return 0;}
    errno=EINPROGRESS;return -1;
}
static int test_fcntl(int fd,int command,...) { (void)fd;(void)command;return 0; }
static int test_close(int fd) { (void)fd;atomic_fetch_add(&socket_closed,1);return 0; }
static int test_getsockopt(int fd,int a,int b,void* p,socklen_t* n) { (void)fd;(void)a;(void)b;(void)n;*(int*)p=atomic_load(&sockopt_error);return 0; }
static int test_setsockopt(int fd,int a,int b,const void* p,socklen_t n) { (void)fd;(void)a;(void)b;(void)p;(void)n;return 0; }
enum { LINK_UNAVAILABLE, LINK_SWITCH, LINK_TRANSIENT, LINK_ALIAS, LINK_READ_ERROR, LINK_NO_ADDRESS, LINK_FLAPPING };
static int link_scenario, link_queries;
static int test_getsockname(int fd,struct sockaddr* out,socklen_t* len) {
    (void)fd;
    if(!link_scenario)return -1;
    struct sockaddr_in address={0};address.sin_family=AF_INET;address.sin_addr.s_addr=0x0100000a;
    assert(*len>=(socklen_t)sizeof(address));memcpy(out,&address,sizeof(address));*len=sizeof(address);return 0;
}
static void fake_interface(struct ifreq* out,const char* name,uint32_t address) {
    struct sockaddr_in addr={0};addr.sin_family=AF_INET;addr.sin_addr.s_addr=address;
    memset(out,0,sizeof(*out));snprintf(out->ifr_name,IFNAMSIZ,"%s",name);memcpy(&out->ifr_addr,&addr,sizeof(addr));
}
static int test_ioctl(int fd,unsigned long request,struct ifconf* list) {
    (void)fd;assert(request==SIOCGIFCONF&&list->ifc_len>=(int)(sizeof(struct ifreq)*2));
    int sample=link_queries++;
    if(link_scenario==LINK_READ_ERROR&&sample%2==0&&sample){errno=EACCES;return -1;}
    uint32_t addr=0x0100000a;
    if(sample>0 && !(link_scenario==LINK_TRANSIENT&&sample!=1))addr=0x0200000a;
    if(link_scenario==LINK_FLAPPING&&sample&&sample%2==0)addr=0x0300000a;
    if(link_scenario==LINK_NO_ADDRESS&&sample){list->ifc_len=0;return 0;}
    fake_interface(&list->ifc_req[0],"net7",addr);
    fake_interface(&list->ifc_req[1],"other",link_scenario==LINK_ALIAS ? 0x0100000a : 0x0400000a);
    list->ifc_len=2*sizeof(struct ifreq);return 0;
}
static int test_select(int n,fd_set* r,fd_set* w,fd_set* e,struct timeval* tv) {
    (void)n;(void)r;(void)e;wait_direction=w?1:0;
    if(cancel_on_wait){pthread_mutex_lock(&g_lock);cancel_on_wait->stop=1;pthread_mutex_unlock(&g_lock);}
    if(atomic_load(&fake_clock)) atomic_fetch_add(&fake_now,tv->tv_sec*1000+tv->tv_usec/1000);
    else { struct timespec p={0,1000000};nanosleep(&p,NULL); }
    return atomic_load(&ready_mode);
}
static void make_response(const char* request,int len) {
    const char* p=strstr(request,"Sec-WebSocket-Key: ");
    if(!p || len<50)return;
    p+=19;char key[64],concat[160],accept[64];size_t n=strcspn(p,"\r\n");if(n>=sizeof(key))return;
    memcpy(key,p,n);key[n]=0;snprintf(concat,sizeof(concat),"%s%s",key,WS_GUID);
    unsigned char digest[20];SHA1((unsigned char*)concat,strlen(concat),digest);base64_encode(digest,20,accept,sizeof(accept));
    if(atomic_load(&handshake_variant)==1)snprintf(http_response,sizeof(http_response),"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nX-Unrelated: %s\r\n\r\n",accept);
    else if(atomic_load(&handshake_variant)==2)snprintf(http_response,sizeof(http_response),"HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: %s\r\n\r\n",accept);
    else snprintf(http_response,sizeof(http_response),"HTTP/1.1 101 Switching Protocols\r\nUpgrade: WebSocket\r\nConnection: keep-alive, Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n",accept);
    atomic_store(&response_offset,0);
}
static int test_send(int fd,const void* p,size_t n,int flags) {
    (void)fd;(void)flags;
    if(capture_control&&block_after_control&&control_wire_len){errno=EAGAIN;return -1;}
    if(atomic_load(&send_error)){errno=atomic_load(&send_error);return -1;}
    if(atomic_load(&io_mode)==1){errno=EAGAIN;return -1;}
    if(atomic_load(&io_mode)==2){errno=EPIPE;return -1;}
    if(worker_case==WORKER_BLOCKED_CONTROL&&n>=2&&(((const unsigned char*)p)[0]&15)==10){errno=EAGAIN;return -1;}
    if(n>4&&!memcmp(p,"GET ",4))make_response(p,(int)n);
    else if(worker_case&&n>=2) {
        const unsigned char opcode=((const unsigned char*)p)[0]&15;
        if(opcode==9){client_pings++;if(client_pings==1)worker_ping_at=monotonic_ms();}
        else if(opcode==10)client_pongs++;
        else if(opcode==8)client_closes++;
    }
    if(atomic_load(&fake_clock))atomic_fetch_add(&fake_now,atomic_load(&send_cost));
    int chunk=atomic_load(&slow_chunk);if(chunk>0&&(size_t)chunk<n)n=(size_t)chunk; /* 慢上行：每次只被内核收下一小块 */
    if(capture_control){assert(n<=sizeof(control_wire)-control_wire_len);memcpy(control_wire+control_wire_len,p,n);control_wire_len+=n;}
    return (int)n;
}
static int test_recv(int fd,void* p,size_t n,int flags) {
    (void)fd;(void)flags;
    if(atomic_load(&recv_error)){errno=atomic_load(&recv_error);return -1;}
    if(atomic_load(&io_mode)==3){int off=atomic_load(&response_offset);size_t left=strlen(http_response)-(size_t)off;if(left){if(n>left)n=left;memcpy(p,http_response+off,n);atomic_fetch_add(&response_offset,(int)n);return (int)n;}}
    if(worker_case) {
        static const unsigned char ping[]={0x89,0},close_frame[]={0x88,2,0x03,0xe8},partial[]={0x81,2,'o'};
        if(worker_case>=WORKER_QUEUED_TLS_PONG&&g_connection->awaiting_pong) {
            const int64_t now=monotonic_ms(),deadline=g_connection->pong_deadline;
            if(worker_case==WORKER_FLOOD_PONG) {
                unsigned char wrong[]={0x8a,8,0,0,0,0,0,0,0,0};assert(n>=sizeof(wrong));
                memcpy(p,wrong,sizeof(wrong));worker_reads++;assert(worker_reads<1000);
                if(now<deadline)atomic_fetch_add(&fake_now,WAIT_SLICE_MS);
                return sizeof(wrong);
            }
            const int slow=worker_case==WORKER_SLOW_QUEUED_PONG||worker_case==WORKER_SLOW_LIVE_PONG;
            if(slow&&worker_case!=WORKER_SLOW_LIVE_PONG&&!worker_wire_len&&now<deadline-10000){errno=EAGAIN;return -1;}
            if(!slow&&!worker_wire_len&&now<deadline-WAIT_SLICE_MS){errno=EAGAIN;return -1;}
            if(worker_case==WORKER_STOP_DRAIN&&worker_reads==1) {
                pthread_mutex_lock(&g_lock);g_connection->stop=1;pthread_mutex_unlock(&g_lock);
                errno=EAGAIN;return -1;
            }
            if(worker_case==WORKER_SLOW_LIVE_PONG&&worker_reads>=10&&now<worker_ping_at+40210){errno=EAGAIN;return -1;}
            if(!worker_wire_len)make_worker_wire();
            size_t left=worker_wire_len-worker_wire_offset;
            if(left) {
                if(n>left)n=left;if(slow&&now<deadline&&n>1024)n=1024;
                memcpy(p,worker_wire+worker_wire_offset,n);worker_wire_offset+=n;worker_reads++;
                if(slow&&now<deadline)atomic_fetch_add(&fake_now,1050);
                else if(!slow&&worker_reads==1)atomic_store(&fake_now,deadline+1);
                return (int)n;
            }
        }
        if(worker_case>=WORKER_QUEUED_TLS_PONG&&worker_wire_len&&worker_wire_offset==worker_wire_len&&!g_connection->awaiting_pong) {
            assert(n>=sizeof(close_frame));memcpy(p,close_frame,sizeof(close_frame));return sizeof(close_frame);
        }
        if((worker_case==WORKER_RESUME_PING||worker_case==WORKER_RESUME_CLOSE)&&!worker_step&&g_connection->awaiting_pong) {
            const unsigned char* frame=worker_case==WORKER_RESUME_PING?ping:close_frame;
            size_t len=worker_case==WORKER_RESUME_PING?sizeof(ping):sizeof(close_frame);
            assert(n>=len);memcpy(p,frame,len);worker_step=1;
            /* Freeze after read readiness, before the worker can parse this control frame. */
            atomic_store(&fake_now,g_connection->pong_deadline+1000);return (int)len;
        }
        if((worker_case==WORKER_RESUME_PARTIAL||worker_case==WORKER_STALL_PARTIAL)&&!worker_step) {
            assert(n>=sizeof(partial));memcpy(p,partial,sizeof(partial));worker_step=1;return sizeof(partial);
        }
        if(worker_case==WORKER_RESUME_PARTIAL&&worker_step==1) {
            /* A partial-frame deadline is now armed; freeze without receiving progress. */
            atomic_fetch_add(&fake_now,PONG_TIMEOUT_MS+1000);worker_step=2;
        } else if(worker_case==WORKER_RESUME_PARTIAL&&worker_step==2) {
            *(char*)p='k';worker_step=3;return 1;
        } else if((worker_case==WORKER_RESUME_PING&&worker_step==1)||(worker_case==WORKER_RESUME_PARTIAL&&worker_step==3)) {
            assert(n>=sizeof(close_frame));memcpy(p,close_frame,sizeof(close_frame));worker_step++;return sizeof(close_frame);
        }
    }
    errno=EAGAIN;return -1;
}
static void test_resolver_cancelled(void* arg) {
    (void)arg;atomic_fetch_add(&resolver_cancelled,1);
}
static int test_getaddrinfo(const char* host,const char* port,const struct addrinfo* hints,struct addrinfo** out) {
    (void)host;(void)port;(void)hints;
    atomic_fetch_add(&resolver_entered,1);
    pthread_cleanup_push(test_resolver_cancelled,NULL);
    const int64_t deadline=atomic_load(&resolver_timeout_at);
    if(deadline) {
        assert(!pthread_equal(pthread_self(),resolver_caller));
        assert(atomic_load(&resolver_block));
        /* Expire only after the real DNS worker entered this cancellable gate. */
        atomic_store(&fake_now,deadline);
    }
    while(atomic_load(&resolver_block)){pthread_testcancel();struct timespec p={0,1000000};nanosleep(&p,NULL);}
    pthread_cleanup_pop(0);
    atomic_fetch_add(&resolver_completed,1);
    if(atomic_load(&resolver_error)){errno=atomic_load(&resolver_error);return EAI_SYSTEM;}
    int count=atomic_load(&addr_count);if(count<1)count=1;
    struct addrinfo* head=NULL,*tail=NULL;
    for(int i=0;i<count;i++){struct addrinfo* a=calloc(1,sizeof(*a));assert(a);a->ai_family=AF_INET;a->ai_socktype=SOCK_STREAM;if(tail)tail->ai_next=a;else head=a;tail=a;}
    *out=head;return 0;
}
static void test_freeaddrinfo(struct addrinfo* a) { while(a){struct addrinfo* n=a->ai_next;free(a);a=n;} }
static const SSL_METHOD* test_TLS_client_method(void) { return (void*)1; }
static SSL_CTX* test_SSL_CTX_new(const SSL_METHOD* m) { (void)m;return (void*)2; }
static void test_SSL_CTX_free(SSL_CTX* c) { (void)c;assert(pthread_equal(ssl_owner,pthread_self())); }
static long test_SSL_CTX_ctrl(SSL_CTX* c,int cmd,long arg,void* p) { (void)c;(void)cmd;(void)arg;(void)p;return 1; }
static void test_SSL_CTX_set_verify(SSL_CTX* c,int mode,void* callback) { (void)c;(void)callback;verify_mode=mode; }
static int test_SSL_CTX_load_verify_locations(SSL_CTX* c,const char* file,const char* dir){(void)c;(void)file;(void)dir;return ca_available;}
static int test_SSL_CTX_set_default_verify_paths(SSL_CTX* c){(void)c;return ca_available;}
static int test_SSL_set1_host(SSL* s,const char* host){(void)s;verified_host=host&&*host?1:0;return verified_host;}
static X509_VERIFY_PARAM* test_SSL_get0_param(SSL* s){(void)s;return (void*)4;}
static int test_X509_VERIFY_PARAM_set1_ip_asc(X509_VERIFY_PARAM* p,const char* ip){(void)p;verified_host=ip&&*ip?2:0;return verified_host?1:0;}
static long test_SSL_get_verify_result(const SSL* s){(void)s;return cert_valid?X509_V_OK:X509_V_ERR_CERT_HAS_EXPIRED;}
static SSL* test_SSL_new(SSL_CTX* c) { (void)c;ssl_owner=pthread_self();atomic_fetch_add(&tls_created,1);return (void*)3; }
static void test_SSL_free(SSL* s) { (void)s;assert(pthread_equal(ssl_owner,pthread_self()));atomic_fetch_add(&tls_freed,1); }
static int test_SSL_set_fd(SSL* s,int fd) { (void)s;(void)fd;return 1; }
static long test_SSL_ctrl(SSL* s,int cmd,long arg,void* p) { (void)s;(void)cmd;(void)arg;(void)p;return 1; }
static int test_SSL_connect(SSL* s) {
    (void)s;
    if(atomic_load(&tls_mode)>=3)errno=atomic_load(&ssl_errno);
    const int success_at=atomic_load(&tls_success_at);
    if(success_at&&atomic_load(&fake_clock)&&atomic_load(&fake_now)<success_at){errno=EAGAIN;return -1;}
    return atomic_load(&tls_mode)?-1:1;
}
static int test_SSL_get_error(const SSL* s,int n) { (void)s;(void)n;int mode=atomic_load(&tls_mode);if(mode>=3){errno=EIO;return mode==3?SSL_ERROR_SYSCALL:SSL_ERROR_SSL;}return mode==2?SSL_ERROR_WANT_WRITE:SSL_ERROR_WANT_READ; }
static int test_SSL_write(SSL* s,const void* p,int n) { (void)s;if(atomic_load(&tls_mode)>=3)errno=atomic_load(&ssl_errno);if(atomic_load(&tls_mode))return -1;return test_send(7,p,(size_t)n,0); }
static int test_SSL_read(SSL* s,void* p,int n) { (void)s;if(atomic_load(&tls_mode)>=3){errno=atomic_load(&ssl_errno);return -1;}return test_recv(7,p,(size_t)n,0); }

static connection_t c;
static void reset(void) {
    pthread_mutex_lock(&g_lifecycle);assert(!stop_and_join());pthread_mutex_unlock(&g_lifecycle);
    free(g_inbox.data);buf_init(&g_inbox);free(g_outbox.data);buf_init(&g_outbox);
    memset(&c,0,sizeof(c));c.fd=7;c.ping_ms=20000;g_connection=&c;g_state=ST_OPEN;g_failure_event[0]=0;g_outstanding=0;
    g_data_rx_bytes=0;
    verify_mode=0;ca_available=1;cert_valid=1;verified_host=0;
    worker_case=WORKER_NONE;worker_step=client_pings=client_pongs=client_closes=0;
    worker_wire_len=worker_wire_offset=0;worker_reads=0;worker_ping_at=0;
    capture_control=block_after_control=0;control_wire_len=0;
    atomic_store(&socket_error,0);atomic_store(&connect_error,0);atomic_store(&sockopt_error,0);atomic_store(&resolver_error,0);
    atomic_store(&send_error,0);atomic_store(&recv_error,0);atomic_store(&ssl_errno,0);
    atomic_store(&handshake_variant,0);atomic_store(&send_cost,0);atomic_store(&slow_chunk,0);atomic_store(&addr_count,1);atomic_store(&hang_first,0);atomic_store(&hanging_attempts,0);
    atomic_store(&tls_success_at,0);
    atomic_store(&resolver_timeout_at,0);atomic_store(&resolver_completed,0);atomic_store(&resolver_cancelled,0);
    atomic_store(&alloc_fail,-1);atomic_store(&fake_clock,1);atomic_store(&fake_now,1000);atomic_store(&io_mode,0);atomic_store(&tls_mode,0);atomic_store(&ready_mode,0);atomic_store(&resolver_block,0);cancel_on_wait=NULL;wait_direction=-1;
}
static void release_local(void) {g_connection=NULL;}
static void test_buffers(void) {
    reset();buffer_t b={0};assert(!buf_append_str(&b,"before"));char* old=b.data;size_t cap=b.cap;
    atomic_store(&alloc_fail,0);assert(buf_reserve(&b,cap));assert(b.data==old&&b.len==6&&!strcmp(b.data,"before"));
    assert(buf_reserve(&b,SIZE_MAX));free(b.data);release_local();
}
static void test_rx_counter(void) {
    reset();buffer_t in={0},msg={0};int opcode=0;
    const unsigned char text[]={0x81,0x03,'a','b','c'};
    assert(!buf_append(&in,text,sizeof(text)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    assert(g_data_rx_bytes==3);
    const unsigned char pong[]={0x8a,0x08,1,2,3,4,5,6,7,8};
    assert(!buf_append(&in,pong,sizeof(pong)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    assert(g_data_rx_bytes==3); /* control frames are not OneBot data progress */
    const unsigned char partial[]={0x82,0x05,'h','e'};
    assert(!buf_append(&in,partial,sizeof(partial)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    assert(g_data_rx_bytes==5);
    const unsigned char rest[]={'l','l','o'};
    assert(!buf_append(&in,rest,sizeof(rest)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    assert(g_data_rx_bytes==8);
    free(in.data);free(msg.data);release_local();
}
static void test_queues(void) {
    reset();assert(!queue_frame_locked(&c,1,"ok",2));size_t before=g_outbox.len;
    atomic_store(&alloc_fail,0);char data[2048]={0};assert(queue_frame_locked(&c,1,data,sizeof(data)));assert(g_outbox.len==before);assert(g_state==ST_ERROR&&g_failure_event[0]);release_local();
    reset();assert(!push_event(&c,"open"));before=g_inbox.len;assert(push_event_parts(&c,"msg ","",MAX_EVENT_BUFFER));assert(g_inbox.len==before&&g_state==ST_ERROR);release_local();
    reset();atomic_store(&alloc_fail,0);assert(push_event(&c,"open"));assert(!g_inbox.len&&g_failure_event[0]);release_local();
    reset();g_outstanding=MAX_OUTBOX;assert(queue_frame_locked(&c,1,"x",1));assert(!g_outbox.len&&g_state==ST_ERROR);g_outstanding=0;release_local();
    reset();assert(!queue_frame_locked(&c,1,"ok",2));atomic_store(&io_mode,2);assert(drain_outbox(&c));assert(!g_outstanding&&g_state==ST_ERROR&&strstr(g_detail,"发送"));release_local();
}
static void test_deadlines(void) {
    reset();atomic_store(&io_mode,1);assert(raw_write_all(&c,"x",1,1100)==IO_TIMEOUT);assert(atomic_load(&fake_now)==1100);assert(wait_direction==1);
    cancel_on_wait=&c;assert(raw_write_all(&c,"x",1,2000)==IO_CANCELLED);release_local();
    reset();char b[8];assert(raw_read(&c,b,sizeof(b),1100)==IO_TIMEOUT);assert(wait_direction==0);cancel_on_wait=&c;assert(raw_read(&c,b,sizeof(b),2000)==IO_CANCELLED);release_local();
    reset();c.ssl=(void*)3;atomic_store(&tls_mode,2);assert(raw_write_all(&c,"x",1,1100)==IO_TIMEOUT);assert(wait_direction==1);release_local();
    reset();atomic_store(&tls_mode,1);assert(tls_connect(&c,"offline",1100)==IO_TIMEOUT);close_socket(&c);release_local();
    reset();atomic_store(&tls_mode,2);cancel_on_wait=&c;assert(tls_connect(&c,"offline",2000)==IO_CANCELLED);assert(wait_direction==1);close_socket(&c);release_local();
    reset();atomic_store(&resolver_block,1);resolver_caller=pthread_self();
    struct addrinfo* a=NULL;
    int entered=atomic_load(&resolver_entered),created=atomic_load(&threads_created),joined=atomic_load(&threads_joined);
    int64_t t=monotonic_ms();atomic_store(&resolver_timeout_at,t+60);
    assert(resolve_host(&c,"offline",80,&a,t+60)==IO_TIMEOUT);
    /* DNS never completed or opened its gate; timeout cancelled and reaped it. */
    assert(atomic_load(&fake_now)==t+60);
    assert(atomic_load(&resolver_entered)==entered+1);
    assert(atomic_load(&resolver_block)&&!atomic_load(&resolver_completed));
    assert(atomic_load(&resolver_cancelled)==1);
    assert(atomic_load(&threads_created)==created+1&&atomic_load(&threads_joined)==joined+1);
    assert(!a);release_local();
}
static void test_weak_network(void) {
    /* 1) 慢上行的大数据帧：每次只写出 100 字节、每次耗 400ms。总耗时远超 10s，但一直有进展，必须写完。 */
    reset();atomic_store(&slow_chunk,100);atomic_store(&send_cost,400);
    {static char big[3000];memset(big,'a',sizeof(big));assert(send_frame_now(&c,1,big,sizeof(big))==0);}release_local();
    /* 2) 即使正在等 pong，数据帧也不被 pong 期限截断（pong 要等写完才读得到） */
    reset();atomic_store(&slow_chunk,100);atomic_store(&send_cost,400);c.next_ping=1000;assert(!heartbeat(&c)&&c.awaiting_pong);
    {static char big[3000];memset(big,'b',sizeof(big));assert(send_frame_now(&c,1,big,sizeof(big))==0);}release_local();
    /* 3) 真正停滞（写不进去）仍然超时，不会无限续期 */
    reset();atomic_store(&io_mode,1);assert(send_frame_now(&c,1,"x",1)==IO_TIMEOUT);release_local();
    /* 4) 控制帧保持原期限：pong 已超时则 ping/pong 写入也不续期 */
    reset();c.next_ping=1000;assert(!heartbeat(&c));assert(c.pong_deadline==fake_now+45000);release_local();
    /* 5) 双栈主机第一个地址黑洞：3s 后回退到下一个地址，而不是吃完 8s 总期限 */
    reset();atomic_store(&addr_count,2);atomic_store(&hang_first,1);
    {long long before=atomic_load(&fake_now);assert(!tcp_connect(&c,"dual",80));long long cost=atomic_load(&fake_now)-before;assert(cost>=3000&&cost<8000);close_socket(&c);}
    release_local();
    /* 6) 只有一个地址时仍按总期限等待，不提前放弃 */
    reset();atomic_store(&addr_count,1);atomic_store(&hang_first,0);assert(tcp_connect(&c,"single",80)==IO_TIMEOUT);release_local();
}
static void test_catchup_control_short_writes(void) {
    for(int tls=0;tls<2;tls++) {
        reset();if(tls)c.ssl=(void*)3;
        capture_control=1;atomic_store(&slow_chunk,2);atomic_store(&send_cost,1);
        c.catchup_until=monotonic_ms()+PONG_DRAIN_MS;
        const unsigned char payload[]={1,2,3,4,5,6,7,8};
        assert(send_frame_now(&c,10,payload,sizeof(payload))==0);
        assert(control_wire_len==14&&control_wire[0]==0x8a&&control_wire[1]==0x88);
        for(size_t i=0;i<sizeof(payload);i++)assert((control_wire[6+i]^control_wire[2+(i&3)])==payload[i]);
        assert(monotonic_ms()==1007&&wait_direction==-1);
        release_local();

        reset();if(tls)c.ssl=(void*)3;
        capture_control=1;block_after_control=1;atomic_store(&slow_chunk,2);
        c.catchup_until=monotonic_ms()+PONG_DRAIN_MS;
        assert(send_frame_now(&c,10,payload,sizeof(payload))==IO_ERROR);
        assert(control_wire_len==2&&monotonic_ms()==1000&&wait_direction==-1);
        release_local();

        reset();if(tls)c.ssl=(void*)3;
        capture_control=1;atomic_store(&slow_chunk,2);atomic_store(&send_cost,30);
        c.catchup_until=monotonic_ms()+PONG_DRAIN_MS;
        assert(send_frame_now(&c,10,payload,sizeof(payload))==IO_ERROR);
        assert(control_wire_len==4&&monotonic_ms()==1060&&wait_direction==-1);
        release_local();
    }
}
static void test_tls_identity(void) {
    reset();assert(!tls_connect(&c,"gateway.example",2000));assert(verify_mode==SSL_VERIFY_PEER&&verified_host==1);close_socket(&c);release_local();
    reset();assert(!tls_connect(&c,"127.0.0.1",2000));assert(verify_mode==SSL_VERIFY_PEER&&verified_host==2);close_socket(&c);release_local();
    reset();ca_available=0;assert(tls_connect(&c,"gateway.example",2000));close_socket(&c);release_local();
    reset();cert_valid=0;assert(tls_connect(&c,"gateway.example",2000));close_socket(&c);release_local();
}
static void test_tls_handshake_reason(int timeout) {
    reset();atomic_store(&ready_mode,1);
    if(timeout)atomic_store(&tls_mode,1);else cert_valid=0;
    c.url="wss://offline/";buffer_t in={0};
    int rc=ws_handshake(&c,&in);
    if(timeout) {
        assert(rc==IO_TIMEOUT&&strstr(g_detail,"TLS 握手超时")&&!strstr(g_detail,"证书"));
    } else {
        assert(rc==IO_ERROR&&strstr(g_detail,"证书校验失败")&&!strstr(g_detail,"超时"));
    }
    assert(verify_mode==SSL_VERIFY_PEER&&verified_host==1);
    close_socket(&c);free(in.data);release_local();
}
static void test_slow_tls_handshake(void) {
    reset();atomic_store(&ready_mode,1);atomic_store(&io_mode,3);
    atomic_store(&tls_success_at,13000);
    c.url="wss://offline/";buffer_t in={0};
    int rc=ws_handshake(&c,&in);
    assert(rc==0&&atomic_load(&fake_now)>=13000);
    close_socket(&c);free(in.data);release_local();
}
static void test_tcp_http(void) {
    reset();assert(tcp_connect(&c,"offline",80)==IO_TIMEOUT);assert(c.fd==-1);release_local();
    reset();cancel_on_wait=&c;assert(tcp_connect(&c,"offline",80)==IO_CANCELLED);assert(c.fd==-1);release_local();
    reset();atomic_store(&ready_mode,1);assert(!tcp_connect(&c,"offline",80));close_socket(&c);release_local();
    reset();atomic_store(&ready_mode,1);c.url="ws://offline/";buffer_t in={0};assert(ws_handshake(&c,&in));assert(g_state==ST_ERROR&&strstr(g_detail,"HTTP"));close_socket(&c);free(in.data);release_local();
    reset();atomic_store(&ready_mode,1);atomic_store(&io_mode,1);c.url="ws://offline/";buf_init(&in);assert(ws_handshake(&c,&in));assert(g_state==ST_ERROR&&strstr(g_detail,"HTTP"));close_socket(&c);free(in.data);release_local();
    reset();atomic_store(&ready_mode,1);atomic_store(&io_mode,3);c.url="ws://offline/";buf_init(&in);assert(!ws_handshake(&c,&in));assert(!in.len);close_socket(&c);free(in.data);release_local();
    for(int variant=1;variant<=2;variant++){reset();atomic_store(&ready_mode,1);atomic_store(&io_mode,3);atomic_store(&handshake_variant,variant);c.url="ws://offline/";buf_init(&in);assert(ws_handshake(&c,&in));assert(g_state==ST_ERROR);close_socket(&c);free(in.data);release_local();}
}
static void test_permission_errors(void) {
    for(int mode=0;mode<4;mode++) {
        reset();atomic_store(&addr_count,2);atomic_store(&ready_mode,1);
        int before=atomic_load(&socket_count);
        if(mode==0)atomic_store(&socket_error,EACCES);
        if(mode==1)atomic_store(&connect_error,EPERM);
        if(mode==2)atomic_store(&sockopt_error,EACCES);
        if(mode==3)atomic_store(&resolver_error,EACCES);
        c.url="ws://offline/";buffer_t in={0};
        assert(ws_handshake(&c,&in)==IO_ERROR);
        assert(strstr(g_detail,mode==1?"EPERM":"EACCES"));
        assert(atomic_load(&socket_count)-before==(mode==3?0:1)); /* DNS denial precedes sockets; no address fallback after a permission refusal. */
        free(in.data);release_local();
    }
}
static void test_io_permission_errors(void) {
    const int errors[]={EACCES,EPERM};
    for(int tls=0;tls<2;tls++)for(int i=0;i<2;i++) {
        reset();if(tls){c.ssl=(void*)3;atomic_store(&tls_mode,3);atomic_store(&ssl_errno,errors[i]);}else atomic_store(&send_error,errors[i]);
        assert(raw_write_all(&c,"x",1,2000)==IO_ERROR);
        assert(c.error_no==errors[i]&&!strcmp(c.error_op,tls?"SSL_write":"send"));
        fail(&c,"send failed");assert(g_error_no==errors[i]);release_local();
        reset();if(tls){c.ssl=(void*)3;atomic_store(&tls_mode,3);atomic_store(&ssl_errno,errors[i]);}else atomic_store(&recv_error,errors[i]);
        char byte;assert(raw_read(&c,&byte,1,2000)==IO_ERROR);
        assert(c.error_no==errors[i]&&!strcmp(c.error_op,tls?"SSL_read":"recv"));
        fail(&c,"recv failed");assert(g_error_no==errors[i]);release_local();
    }
    for(int i=0;i<2;i++) {
        reset();atomic_store(&tls_mode,3);atomic_store(&ssl_errno,errors[i]);
        assert(tls_connect(&c,"offline",2000)==IO_ERROR);
        assert(c.error_no==errors[i]&&!strcmp(c.error_op,"SSL_connect"));close_socket(&c);release_local();
    }
    reset();c.ssl=(void*)3;atomic_store(&tls_mode,4);atomic_store(&ssl_errno,EACCES);
    assert(raw_write_all(&c,"x",1,2000)==IO_ERROR&&!c.error_no);char byte;assert(raw_read(&c,&byte,1,2000)==IO_ERROR&&!c.error_no);release_local();
    reset();atomic_store(&tls_mode,4);atomic_store(&ssl_errno,EPERM);
    assert(tls_connect(&c,"offline",2000)==IO_ERROR&&!c.error_no);close_socket(&c);release_local();
}
static void test_frames(void) {
    const unsigned char bad[][10]={{0x81,127,0xff,0xff,0xff,0xff,0xff,0xff,0xff,0xff},{0x81,127,0,0,0,1,0,0,0,0},{0x89,126},{0x09,0},{0xc1,0},{0x81,0x80},{0x80,0}};
    const size_t sizes[]={10,10,2,2,2,2,2};
    for(size_t i=0;i<sizeof(sizes)/sizeof(*sizes);i++){reset();buffer_t in={0},msg={0};int op=0;assert(!buf_append(&in,bad[i],sizes[i]));assert(parse_frames(&c,&in,&msg,&op));assert(g_state==ST_ERROR);free(in.data);free(msg.data);release_local();}
    reset();buffer_t in={0},msg={0};int op=0;const unsigned char good[]={0x01,2,'a','b',0x89,0,0x80,1,'c'};assert(!buf_append(&in,good,sizeof(good)));assert(!parse_frames(&c,&in,&msg,&op));assert(!op&&!in.len&&!strcmp(g_inbox.data,"msg abc"));free(in.data);free(msg.data);release_local();
    reset();buf_init(&in);buf_init(&msg);op=1;msg.len=MAX_MESSAGE;const unsigned char cont[]={0x80,1,'x'};assert(!buf_append(&in,cont,sizeof(cont)));assert(parse_frames(&c,&in,&msg,&op));assert(strstr(g_detail,"分片"));free(in.data);release_local();
    reset();buf_init(&in);buf_init(&msg);op=0;const unsigned char fragmented[]={1,1,'a'};assert(!buf_append(&in,fragmented,sizeof(fragmented)));atomic_store(&alloc_fail,0);assert(parse_frames(&c,&in,&msg,&op));assert(!msg.len&&g_state==ST_ERROR);free(in.data);release_local();
}
static void test_outbox_fairness(void) {
    reset();c.next_ping=1000;assert(!heartbeat(&c));
    for(int i=0;i<4;i++)assert(!queue_frame_locked(&c,1,"x",1));
    atomic_store(&send_cost,4000);
    assert(!drain_outbox(&c));
    assert(g_outstanding>0&&g_state==ST_OPEN); /* yield so an already-arrived pong can be read */
    assert(!handle_frame(&c,10,(char*)c.ping_payload,8));
    for(int i=0;i<4&&g_outstanding;i++)assert(!drain_outbox(&c));
    assert(!g_outstanding&&g_state==ST_OPEN);release_local();
}
static void test_heartbeat(void) {
    reset();
    c.next_ping = 1000;
    assert(!heartbeat(&c) && c.awaiting_pong);
    unsigned char wrong[8] = {0};
    assert(!handle_frame(&c, 10, (char*)wrong, 8) && c.awaiting_pong);
    assert(!handle_frame(&c, 10, (char*)c.ping_payload, 8) && !c.awaiting_pong);

    atomic_store(&fake_now, c.next_ping);
    assert(!heartbeat(&c) && c.awaiting_pong);
    const uint64_t before_suspend = c.ping_seq;
    atomic_store(&fake_now, c.pong_deadline + 1);
    assert(!heartbeat(&c) && c.awaiting_pong && c.ping_seq == before_suspend + 1);

    // 正常调度期间每次检查的间隔很短，仍应在期限到达时断开。
    const int64_t deadline = c.pong_deadline;
    for (int64_t tick = c.last_beat + WAIT_SLICE_MS; tick < deadline; tick += WAIT_SLICE_MS) {
        atomic_store(&fake_now, tick);
        assert(!heartbeat(&c) && c.awaiting_pong);
    }
    atomic_store(&fake_now, deadline);
    assert(heartbeat(&c) && g_state == ST_ERROR);
    release_local();
}
static void test_delayed_pong(void) {
    reset();worker_case=WORKER_STALL_PONG;
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    int64_t start=monotonic_ms();
    for (int i=1;i<=805;i++) {
        atomic_store(&fake_now,start+50*i);
        assert(!heartbeat(&c)&&g_state==ST_OPEN);
    }
    assert(client_pings==1&&c.awaiting_pong);
    unsigned char pong[8];memcpy(pong,c.ping_payload,8);
    assert(!handle_frame(&c,10,(const char*)pong,8)&&!c.awaiting_pong);
    assert(c.next_ping>monotonic_ms());
    release_local();
}
static void deliver_test_data(connection_t* c, const char* payload) {
    buffer_t in={0},msg={0};int opcode=0;
    const size_t n=strlen(payload);
    assert(n<126);
    unsigned char frame[128];frame[0]=0x81;frame[1]=(unsigned char)n;
    if(n)memcpy(frame+2,payload,n);
    assert(!buf_append(&in,frame,n+2));
    assert(!parse_frames(c,&in,&msg,&opcode));
    assert(!in.len);
    free(in.data);free(msg.data);
}
static void test_delayed_pong_with_traffic(void) {
    reset();worker_case=WORKER_STALL_PONG;
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    unsigned char first[8];memcpy(first,c.ping_payload,sizeof(first));
    const int64_t start=monotonic_ms();
    for(int tick=1;tick<=1150;tick++) {
        atomic_store(&fake_now,start+tick*50);
        if(tick==45||tick==150||tick==320||tick==880) {
            /* Reproduce application frames arriving inside the missing Pong window. */
            deliver_test_data(&c,"{}");
        }
        if(tick==1120) {
            assert(!handle_frame(&c,10,(const char*)first,sizeof(first)));
            assert(!c.awaiting_pong&&g_state==ST_OPEN);
            break;
        }
        const int rc=heartbeat(&c);
        assert(rc==0&&g_state==ST_OPEN);
        if(tick==900)assert(c.awaiting_pong&&c.pong_deadline>monotonic_ms());
    }
    assert(client_pings==1);
    release_local();
}
static void test_progress_extends_pong(void) {
    reset();worker_case=WORKER_STALL_PONG;
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    const int64_t start=monotonic_ms();
    for(int tick=1;tick<=4500;tick++) {
        atomic_store(&fake_now,start+tick*50);
        /* Valid OneBot data every 20s for 225s; no Pong is delivered at all. */
        if(tick%400==0)deliver_test_data(&c,"{}");
        assert(!heartbeat(&c)&&g_state==ST_OPEN);
    }
    assert(client_pings==1);
    /* A live stream must not postpone failure once inbound progress stops. */
    const int64_t stopped=monotonic_ms();
    int failed=0;
    for(int tick=1;tick<=1000;tick++) {
        atomic_store(&fake_now,stopped+tick*50);
        if(heartbeat(&c)){failed=tick;break;}
        assert(g_state==ST_OPEN);
    }
    /* Last payload was at tick 4400; the deadline is exactly 45s later (tick 5300). */
    assert(failed==800&&g_state==ST_ERROR&&strstr(g_detail,"Pong 超时"));
    release_local();
}
static void test_fragmented_progress(void) {
    reset();worker_case=WORKER_STALL_PONG;
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    const int64_t start=monotonic_ms();
    buffer_t in={0},msg={0};int opcode=0;
    const unsigned char first[]={0x01,0x01,'a'};
    const unsigned char cont[]={0x00,0x01,'b'};
    atomic_store(&fake_now,start+40000);c.last_beat=atomic_load(&fake_now);assert(!heartbeat(&c)&&g_state==ST_OPEN);
    assert(!buf_append(&in,first,sizeof(first)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    /* A non-final fragment is still live inbound data even without a Pong. */
    atomic_store(&fake_now,start+50000);c.last_beat=atomic_load(&fake_now);
    assert(!heartbeat(&c)&&g_state==ST_OPEN);
    atomic_store(&fake_now,start+80000);c.last_beat=atomic_load(&fake_now);assert(!heartbeat(&c)&&g_state==ST_OPEN);
    assert(!buf_append(&in,cont,sizeof(cont)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    atomic_store(&fake_now,start+90000);c.last_beat=atomic_load(&fake_now);
    assert(!heartbeat(&c)&&g_state==ST_OPEN);
    atomic_store(&fake_now,start+125000);c.last_beat=atomic_load(&fake_now);
    assert(heartbeat(&c)&&g_state==ST_ERROR&&strstr(g_detail,"Pong 超时"));
    free(in.data);free(msg.data);release_local();
}
static void test_server_ping_not_data_progress(void) {
    reset();
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    const int64_t start=monotonic_ms();
    atomic_store(&fake_now,start+44999);c.last_beat=atomic_load(&fake_now);
    assert(!heartbeat(&c));
    assert(!handle_frame(&c,9,"",0));
    atomic_store(&fake_now,start+45000);c.last_beat=atomic_load(&fake_now);
    assert(heartbeat(&c)&&g_state==ST_ERROR&&strstr(g_detail,"Pong 超时"));
    release_local();
}
static void test_empty_final_fragment_does_not_extend(void) {
    reset();
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    const int64_t start=monotonic_ms();
    buffer_t in={0},msg={0};int opcode=0;
    const unsigned char first[]={0x01,0x01,'a'};
    const unsigned char empty_final[]={0x80,0x00};
    atomic_store(&fake_now,start+40000);c.last_beat=atomic_load(&fake_now);
    assert(!heartbeat(&c)&&g_state==ST_OPEN);
    assert(!buf_append(&in,first,sizeof(first)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    atomic_store(&fake_now,start+80000);c.last_beat=atomic_load(&fake_now);
    assert(!buf_append(&in,empty_final,sizeof(empty_final)));
    assert(!parse_frames(&c,&in,&msg,&opcode));
    atomic_store(&fake_now,start+85000);c.last_beat=atomic_load(&fake_now);
    assert(heartbeat(&c)&&g_state==ST_ERROR&&strstr(g_detail,"Pong 超时"));
    free(in.data);free(msg.data);release_local();
}
static void test_worker_address_change(int scenario) {
    reset();worker_case=WORKER_STALL_PONG;link_scenario=scenario;link_queries=0;
    atomic_store(&ready_mode,1);atomic_store(&io_mode,3);
    c.url="wss://offline/";
    int64_t started=monotonic_ms();ws_worker(&c);
    int64_t elapsed=monotonic_ms()-started;
    printf("source scenario=%d elapsed=%lldms queries=%d detail=%s\n",scenario,(long long)elapsed,link_queries,g_detail);fflush(stdout);
    if(scenario==LINK_SWITCH) {
        assert(g_state==ST_ERROR && !g_error_no && strstr(g_detail,"本地网络地址已变化"));
        assert(elapsed>=3000 && elapsed<8000 && link_queries==3 && client_pings==0);
    } else {
        assert(g_state==ST_ERROR && !g_error_no && strstr(g_detail,"Pong 超时"));
        assert(elapsed>=65000 && link_queries<40);
    }
    link_scenario=LINK_UNAVAILABLE;release_local();
}
static void test_worker_deadlines(int scenario) {
    reset();worker_case=scenario;atomic_store(&ready_mode,1);atomic_store(&io_mode,3);
    /* Execute the real handshake and complete worker loop, including buffered parsing and deadlines. */
    c.url="ws://offline/";ws_worker(&c);
    printf("worker scenario=%d state=%d detail=%s pings=%d pongs=%d closes=%d inbox=%s\n",scenario,g_state,g_detail,client_pings,client_pongs,client_closes,g_inbox.data?g_inbox.data:"");fflush(stdout);
    assert(c.done);
    if(scenario==WORKER_STALL_PARTIAL) {
        assert(g_state==ST_ERROR&&strstr(g_detail,"帧接收超时"));
        assert(client_pings==1);
    } else if(scenario==WORKER_STALL_PONG) {
        assert(g_state==ST_ERROR&&strstr(g_detail,"Pong 超时"));
        assert(client_pings==1);
    } else {
        assert(g_state==ST_CLOSED&&c.peer_closed&&!g_failure_event[0]);
        assert(client_closes==1&&strstr(g_inbox.data,"close 1000"));
        if(scenario==WORKER_RESUME_PING)assert(client_pongs==1&&client_pings==2);
        if(scenario==WORKER_RESUME_PARTIAL)assert(strstr(g_inbox.data,"msg ok"));
    }
    release_local();
}
static void test_worker_pong_queue(int scenario) {
    reset();worker_case=scenario;atomic_store(&ready_mode,1);atomic_store(&io_mode,3);
    c.url="wss://offline/";ws_worker(&c);
    const int64_t elapsed=monotonic_ms()-worker_ping_at;
    printf("pong queue scenario=%d state=%d detail=%s reads=%d queued=%zu elapsed=%lldms\n",scenario,g_state,g_detail,worker_reads,worker_wire_len-worker_wire_offset,(long long)elapsed);fflush(stdout);
    assert(c.done);
    if(scenario==WORKER_SLOW_LIVE_PONG) {
        /* A 12 KiB data frame is making progress when its queued Pong falls behind. */
        assert(client_pings==1&&g_state==ST_CLOSED&&c.peer_closed&&!g_failure_event[0]);
        assert(worker_wire_offset==worker_wire_len&&strstr(g_inbox.data,"msg {\"post_type\""));
        assert(elapsed>=40210&&elapsed<PONG_TIMEOUT_MS);
        release_local();return;
    }
    assert(client_pings==1);
    if(scenario==WORKER_QUEUED_TLS_PONG||scenario==WORKER_SLOW_QUEUED_PONG||scenario==WORKER_QUEUED_PING_PONG) {
        assert(g_state==ST_CLOSED&&c.peer_closed&&!g_failure_event[0]);
        assert(worker_wire_offset==worker_wire_len&&worker_reads>1);
        assert(strstr(g_inbox.data,"msg {\"post_type\""));
        /* Data frames may extend the silence deadline while the queued Pong catches up. */
        assert(elapsed>PONG_TIMEOUT_MS&&elapsed<PONG_TIMEOUT_MS*2);
        if(scenario==WORKER_QUEUED_PING_PONG)assert(client_pongs==1);
    } else if(scenario==WORKER_BLOCKED_CONTROL) {
        assert(g_state==ST_ERROR&&strstr(g_detail,"Pong 发送失败"));
        assert(elapsed==PONG_TIMEOUT_MS+1&&client_pongs==0);
    } else if(scenario==WORKER_STOP_DRAIN) {
        assert(g_state==ST_CLOSED&&!g_failure_event[0]);
        assert(worker_reads==1);
    } else {
        assert(g_state==ST_ERROR&&strstr(g_detail,"Pong 超时"));
        assert(elapsed>=PONG_TIMEOUT_MS&&elapsed<=PONG_TIMEOUT_MS+1000);
        assert(strstr(g_detail,"bytesSincePing=")&&strstr(g_detail,"framesSincePing="));
        assert(strstr(g_detail,"lastBeatGap=")&&strstr(g_detail,"inBuffered=")&&strstr(g_detail,"SSL_pending="));
        assert(strstr(g_detail,"drainReads=")&&strstr(g_detail,"drainFrames=")&&strstr(g_detail,"drainBytes=")&&strstr(g_detail,"capHit="));
        if(scenario==WORKER_FLOOD_PONG)assert(worker_reads==PONG_TIMEOUT_MS/WAIT_SLICE_MS+32&&strstr(g_detail,"drainReads=32 ")&&strstr(g_detail,"capHit=1"));
        if(scenario==WORKER_BUFFERED_FLOOD)assert(worker_reads==1&&strstr(g_detail,"framesSincePing=4096 "));
    }
    release_local();
}
static void test_drain_after_control_flood(void) {
    reset();
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    buffer_t in={0},msg={0};int opcode=0;
    unsigned char empty_pong[]={0x8a,0x00};
    for(int i=0;i<64;i++)assert(!buf_append(&in,empty_pong,sizeof(empty_pong)));
    const unsigned char data[]={0x81,0x02,'{','}'};
    assert(!buf_append(&in,data,sizeof(data)));
    const int64_t before=c.pong_deadline;
    atomic_fetch_add(&fake_now,1000);
    int64_t partial=0;
    assert(!drain_received_pong(&c,&in,&msg,&opcode,&partial));
    assert(g_state==ST_OPEN&&c.awaiting_pong&&c.pong_deadline>before);
    free(in.data);free(msg.data);
    release_local();

    reset();
    c.next_ping=monotonic_ms();
    assert(!heartbeat(&c));
    buf_init(&in);buf_init(&msg);opcode=0;
    for(int i=0;i<64;i++)assert(!buf_append(&in,empty_pong,sizeof(empty_pong)));
    unsigned char pong[10]={0x8a,0x08};
    memcpy(pong+2,c.ping_payload,8);
    assert(!buf_append(&in,pong,sizeof(pong)));
    atomic_fetch_add(&fake_now,1000);
    assert(!drain_received_pong(&c,&in,&msg,&opcode,&partial));
    assert(g_state==ST_OPEN&&!c.awaiting_pong);
    free(in.data);free(msg.data);release_local();
}
static void wait_state(int wanted) {
    for(int i=0;i<1000;i++){pthread_mutex_lock(&g_lock);int st=g_state;pthread_mutex_unlock(&g_lock);if(st==wanted)return;struct timespec p={0,1000000};nanosleep(&p,NULL);}assert(!"state timeout");
}
static void test_lifecycle(void) {
    reset();release_local();atomic_store(&fake_clock,0);atomic_store(&ready_mode,1);atomic_store(&tls_mode,1);
    int created=atomic_load(&tls_created),freed=atomic_load(&tls_freed);
    int opened=atomic_load(&socket_count),closed=atomic_load(&socket_closed);
    for(int i=0;i<30;i++) {
        int rc;
        do { rc=start_connection("wss://offline/","","",5000);if(!rc){struct timespec p={0,1000000};nanosleep(&p,NULL);} } while(!rc);
        assert(rc==1);
        for(int j=0;j<1000&&atomic_load(&tls_created)==created+i;j++){struct timespec p={0,1000000};nanosleep(&p,NULL);}
        assert(atomic_load(&tls_created)==created+i+1);request_close();
    }
    pthread_mutex_lock(&g_lifecycle);assert(!stop_and_join());pthread_mutex_unlock(&g_lifecycle);
    assert(!g_joinable&&!g_connection&&atomic_load(&tls_freed)==freed+30);
    assert(atomic_load(&socket_count)-opened==30);
    assert(atomic_load(&socket_closed)-closed==30);
    atomic_store(&io_mode,3);atomic_store(&tls_mode,0);assert(start_connection("ws://offline/","","",5000)==1);wait_state(ST_OPEN);request_close();
    pthread_mutex_lock(&g_lifecycle);assert(!stop_and_join());pthread_mutex_unlock(&g_lifecycle);assert(!g_joinable);
}
static void test_connect_contract(void) {
    reset();release_local();atomic_store(&fake_clock,0);atomic_store(&resolver_block,1);
    int entered=atomic_load(&resolver_entered);
    assert(start_connection("ws://offline/","","",5000)==1);
    for(int i=0;i<1000&&atomic_load(&resolver_entered)==entered;i++){struct timespec p={0,1000000};nanosleep(&p,NULL);}
    assert(atomic_load(&resolver_entered)>entered);
    connection_t* old=g_connection;int created=atomic_load(&threads_created);
    assert(start_connection("ws://second/","","",5000)==0);
    assert(g_connection==old&&atomic_load(&threads_created)==created);
    pthread_mutex_lock(&g_lifecycle);assert(!stop_and_join());pthread_mutex_unlock(&g_lifecycle);
    atomic_store(&resolver_block,0);atomic_store(&create_fail,1);
    assert(start_connection("ws://offline/","","",5000)==-1);
    assert(!g_connection&&!g_joinable&&g_state==ST_ERROR&&g_failure_event[0]);
    atomic_store(&alloc_fail,0);assert(start_connection("ws://offline/","","",5000)==-1);atomic_store(&alloc_fail,-1);
    assert(start_connection("bad://offline","","",5000)==1);
    wait_state(ST_ERROR);
    for(int i=0;i<1000;i++){pthread_mutex_lock(&g_lock);int done=g_connection->done;pthread_mutex_unlock(&g_lock);if(done)break;struct timespec p={0,1000000};nanosleep(&p,NULL);}
    atomic_store(&join_fail,1);assert(start_connection("ws://offline/","","",5000)==-1);
    assert(g_connection&&g_joinable); /* failed join cannot free/reuse old context */
    pthread_mutex_lock(&g_lifecycle);assert(!stop_and_join());pthread_mutex_unlock(&g_lifecycle);
}
int main(int argc,char** argv) {
    if(argc==2) {
        const char* names[]={"resume-ping","resume-close","resume-partial","stalled-partial","stalled-pong",
                             "queued-tls-pong","slow-queued-pong","slow-live-pong","flood-pong","stop-drain",
                             "queued-ping-pong","blocked-control","buffered-flood"};
        for(int i=0;i<13;i++)if(!strcmp(argv[1],names[i])) {
            if(i<5)test_worker_deadlines(i+1);else test_worker_pong_queue(i+1);
            assert(atomic_load(&threads_created)==atomic_load(&threads_joined));
            printf("PASS %s\n",names[i]);return 0;
        }
        fprintf(stderr,"Unknown native scenario: %s\n",argv[1]);return 2;
    }
    for(int scenario=LINK_SWITCH;scenario<=LINK_FLAPPING;scenario++)test_worker_address_change(scenario);
    test_delayed_pong();
    test_tls_handshake_reason(1);test_tls_handshake_reason(0);test_slow_tls_handshake();
    test_delayed_pong_with_traffic();test_progress_extends_pong();test_fragmented_progress();test_server_ping_not_data_progress();test_empty_final_fragment_does_not_extend();test_drain_after_control_flood();
    test_buffers();test_rx_counter();test_queues();test_deadlines();test_weak_network();test_catchup_control_short_writes();test_tls_identity();test_tcp_http();test_permission_errors();test_io_permission_errors();test_frames();test_heartbeat();test_outbox_fairness();test_lifecycle();test_connect_contract();
    for(int scenario=WORKER_RESUME_PING;scenario<=WORKER_STALL_PONG;scenario++)test_worker_deadlines(scenario);
    for(int scenario=WORKER_QUEUED_TLS_PONG;scenario<=WORKER_BUFFERED_FLOOD;scenario++)test_worker_pong_queue(scenario);
    assert(atomic_load(&threads_created)==atomic_load(&threads_joined));
    printf("PASS 38 native suites: allocation/queue faults, TCP/TLS/HTTP deadlines and cancellation, structured permission errno, weak-network progress/fallback, protocol limits, heartbeat, 30 reconnects, connect tri-state, worker suspend recovery/stall controls, queued TLS pong/bounded flood/stop, catch-up control short writes; threads created/joined=%d/%d\n",atomic_load(&threads_created),atomic_load(&threads_joined));return 0;
}
