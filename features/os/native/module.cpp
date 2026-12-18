#include "jquick_config.h"
#include "jqutil_v2/jqutil.h"
#include "jsmodules/JSCModuleExtension.h"
#include <arpa/inet.h>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <dlfcn.h>
#include <exception>
#include <ifaddrs.h>
#include <net/if.h>
#include <netpacket/packet.h>
#include <pwd.h>
#include <sched.h>
#include <signal.h>
#include <sstream>
#include <sys/resource.h>
#include <sys/sysinfo.h>
#include <sys/utsname.h>
#include <unistd.h>

namespace dictpenlib_os {

using namespace JQUTIL_NS;

static const std::vector<std::string> exports = {
    "get_nprocs",   "arch",           "available_parallelism",
    "uname_field",  "memory_info",    "uptime",
    "loadavg",      "homedir",        "tmpdir",
    "hostname",     "constants_json", "get_priority",
    "set_priority", "user_info",      "network_interfaces"};

static void network_interfaces(JQFunctionInfo &info) {
  struct ifaddrs *addresses = nullptr;
  if (getifaddrs(&addresses) != 0) {
    info.GetReturnValue().ThrowInternalError("getifaddrs: %s", strerror(errno));
    return;
  }
  JSContext *ctx = info.GetContext();
  JSValue array = JS_NewArray(ctx);
  if (JS_IsException(array)) {
    freeifaddrs(addresses);
    info.GetReturnValue().SetException();
    return;
  }
  uint32_t index = 0;
  for (const ifaddrs *item = addresses; item; item = item->ifa_next) {
    if (!item->ifa_addr || !item->ifa_netmask || !item->ifa_name)
      continue;
    int family = item->ifa_addr->sa_family;
    if (family != AF_INET && family != AF_INET6)
      continue;
    const void *address;
    const void *mask;
    uint32_t scope = 0;
    size_t length;
    if (family == AF_INET) {
      address =
          &reinterpret_cast<const sockaddr_in *>(item->ifa_addr)->sin_addr;
      mask =
          &reinterpret_cast<const sockaddr_in *>(item->ifa_netmask)->sin_addr;
      length = 4;
    } else {
      const auto *addr = reinterpret_cast<const sockaddr_in6 *>(item->ifa_addr);
      address = &addr->sin6_addr;
      mask =
          &reinterpret_cast<const sockaddr_in6 *>(item->ifa_netmask)->sin6_addr;
      scope = addr->sin6_scope_id;
      length = 16;
    }
    char ip[INET6_ADDRSTRLEN], netmask[INET6_ADDRSTRLEN];
    if (!inet_ntop(family, address, ip, sizeof(ip)) ||
        !inet_ntop(family, mask, netmask, sizeof(netmask))) {
      int error = errno;
      JS_FreeValue(ctx, array);
      freeifaddrs(addresses);
      info.GetReturnValue().ThrowInternalError("inet_ntop: %s",
                                               strerror(error));
      return;
    }
    char mac[18] = "00:00:00:00:00:00";
    for (const ifaddrs *link = addresses; link; link = link->ifa_next) {
      if (!link->ifa_addr || !link->ifa_name ||
          link->ifa_addr->sa_family != AF_PACKET ||
          strcmp(link->ifa_name, item->ifa_name))
        continue;
      const auto *packet =
          reinterpret_cast<const sockaddr_ll *>(link->ifa_addr);
      if (packet->sll_halen == 6)
        snprintf(mac, sizeof(mac), "%02x:%02x:%02x:%02x:%02x:%02x",
                 packet->sll_addr[0], packet->sll_addr[1], packet->sll_addr[2],
                 packet->sll_addr[3], packet->sll_addr[4], packet->sll_addr[5]);
      break;
    }
    JSValue row = JS_NewObject(ctx);
    if (JS_IsException(row)) {
      JS_FreeValue(ctx, array);
      freeifaddrs(addresses);
      info.GetReturnValue().SetException();
      return;
    }
    if (JS_SetPropertyStr(ctx, row, "name", JS_NewString(ctx, item->ifa_name)) <
            0 ||
        JS_SetPropertyStr(ctx, row, "address", JS_NewString(ctx, ip)) < 0 ||
        JS_SetPropertyStr(ctx, row, "netmask", JS_NewString(ctx, netmask)) <
            0 ||
        JS_SetPropertyStr(
            ctx, row, "family",
            JS_NewString(ctx, family == AF_INET ? "IPv4" : "IPv6")) < 0 ||
        JS_SetPropertyStr(ctx, row, "mac", JS_NewString(ctx, mac)) < 0 ||
        JS_SetPropertyStr(
            ctx, row, "internal",
            JS_NewBool(ctx, (item->ifa_flags & IFF_LOOPBACK) != 0)) < 0 ||
        JS_SetPropertyStr(ctx, row, "scopeid", JS_NewUint32(ctx, scope)) < 0 ||
        JS_SetPropertyStr(
            ctx, row, "maskBytes",
            JS_NewArrayBufferCopy(ctx, static_cast<const uint8_t *>(mask),
                                  length)) < 0) {
      JS_FreeValue(ctx, row);
      JS_FreeValue(ctx, array);
      freeifaddrs(addresses);
      info.GetReturnValue().SetException();
      return;
    }
    if (JS_SetPropertyUint32(ctx, array, index++, row) < 0) {
      JS_FreeValue(ctx, array);
      freeifaddrs(addresses);
      info.GetReturnValue().SetException();
      return;
    }
  }
  freeifaddrs(addresses);
  info.GetReturnValue().Set(array);
}

static void user_info(JQFunctionInfo &info) {
  const uid_t uid = geteuid();
  const gid_t gid = getegid();
  long size = sysconf(_SC_GETPW_R_SIZE_MAX);
  if (size < 0)
    size = 16384;
  std::vector<char> buffer(static_cast<size_t>(size));
  struct passwd entry;
  struct passwd *result = nullptr;
  int error;
  while ((error = getpwuid_r(uid, &entry, buffer.data(), buffer.size(),
                             &result)) == ERANGE &&
         buffer.size() < 1024 * 1024) {
    buffer.resize(buffer.size() * 2);
  }
  if (error || !result || !entry.pw_name || !*entry.pw_name || !entry.pw_dir ||
      !*entry.pw_dir) {
    info.GetReturnValue().ThrowInternalError(
        "userInfo: %s",
        error ? strerror(error) : "user information unavailable");
    return;
  }
  JSContext *ctx = info.GetContext();
  JSValue object = JS_NewObject(ctx);
  if (JS_IsException(object)) {
    info.GetReturnValue().SetException();
    return;
  }
  auto addString = [&](const char *name, const char *value) {
    if (!value)
      value = "";
    return JS_SetPropertyStr(
        ctx, object, name,
        JS_NewArrayBufferCopy(ctx, reinterpret_cast<const uint8_t *>(value),
                              strlen(value)));
  };
  if (JS_SetPropertyStr(ctx, object, "uid", JS_NewUint32(ctx, uid)) < 0 ||
      JS_SetPropertyStr(ctx, object, "gid", JS_NewUint32(ctx, gid)) < 0 ||
      addString("username", entry.pw_name) < 0 ||
      addString("homedir", entry.pw_dir) < 0 ||
      addString("shell", entry.pw_shell) < 0) {
    JS_FreeValue(ctx, object);
    info.GetReturnValue().SetException();
    return;
  }
  info.GetReturnValue().Set(object);
}

static void get_priority(JQFunctionInfo &info) {
  int32_t pid;
  if (JS_ToInt32(info.GetContext(), &pid, info[0]) < 0) {
    info.GetReturnValue().SetException();
    return;
  }
  errno = 0;
  int priority = getpriority(PRIO_PROCESS, static_cast<id_t>(pid));
  if (priority == -1 && errno != 0) {
    info.GetReturnValue().ThrowInternalError("getpriority: %s",
                                             strerror(errno));
    return;
  }
  info.GetReturnValue().Set(priority);
}

static void set_priority(JQFunctionInfo &info) {
  int32_t pid, priority;
  if (JS_ToInt32(info.GetContext(), &pid, info[0]) < 0 ||
      JS_ToInt32(info.GetContext(), &priority, info[1]) < 0) {
    info.GetReturnValue().SetException();
    return;
  }
  if (setpriority(PRIO_PROCESS, static_cast<id_t>(pid), priority) != 0)
    info.GetReturnValue().ThrowInternalError("setpriority: %s",
                                             strerror(errno));
}

static void constants_json(JQFunctionInfo &info) {
  std::ostringstream out;
  bool first = true;
  auto add = [&](const char *name, int value) {
    if (!first)
      out << ',';
    first = false;
    out << '"' << name << "\":" << value;
  };
#define OS_CONSTANT(name) add(#name, name)
  out << "{\"errno\":{";
  OS_CONSTANT(E2BIG);
  OS_CONSTANT(EACCES);
  OS_CONSTANT(EADDRINUSE);
  OS_CONSTANT(EADDRNOTAVAIL);
  OS_CONSTANT(EAFNOSUPPORT);
  OS_CONSTANT(EAGAIN);
  OS_CONSTANT(EALREADY);
  OS_CONSTANT(EBADF);
  OS_CONSTANT(EBADMSG);
  OS_CONSTANT(EBUSY);
  OS_CONSTANT(ECANCELED);
  OS_CONSTANT(ECHILD);
  OS_CONSTANT(ECONNABORTED);
  OS_CONSTANT(ECONNREFUSED);
  OS_CONSTANT(ECONNRESET);
  OS_CONSTANT(EDEADLK);
  OS_CONSTANT(EDESTADDRREQ);
  OS_CONSTANT(EDOM);
  OS_CONSTANT(EDQUOT);
  OS_CONSTANT(EEXIST);
  OS_CONSTANT(EFAULT);
  OS_CONSTANT(EFBIG);
  OS_CONSTANT(EHOSTUNREACH);
  OS_CONSTANT(EIDRM);
  OS_CONSTANT(EILSEQ);
  OS_CONSTANT(EINPROGRESS);
  OS_CONSTANT(EINTR);
  OS_CONSTANT(EINVAL);
  OS_CONSTANT(EIO);
  OS_CONSTANT(EISCONN);
  OS_CONSTANT(EISDIR);
  OS_CONSTANT(ELOOP);
  OS_CONSTANT(EMFILE);
  OS_CONSTANT(EMLINK);
  OS_CONSTANT(EMSGSIZE);
  OS_CONSTANT(EMULTIHOP);
  OS_CONSTANT(ENAMETOOLONG);
  OS_CONSTANT(ENETDOWN);
  OS_CONSTANT(ENETRESET);
  OS_CONSTANT(ENETUNREACH);
  OS_CONSTANT(ENFILE);
  OS_CONSTANT(ENOBUFS);
  OS_CONSTANT(ENODATA);
  OS_CONSTANT(ENODEV);
  OS_CONSTANT(ENOENT);
  OS_CONSTANT(ENOEXEC);
  OS_CONSTANT(ENOLCK);
  OS_CONSTANT(ENOLINK);
  OS_CONSTANT(ENOMEM);
  OS_CONSTANT(ENOMSG);
  OS_CONSTANT(ENOPROTOOPT);
  OS_CONSTANT(ENOSPC);
  OS_CONSTANT(ENOSR);
  OS_CONSTANT(ENOSTR);
  OS_CONSTANT(ENOSYS);
  OS_CONSTANT(ENOTCONN);
  OS_CONSTANT(ENOTDIR);
  OS_CONSTANT(ENOTEMPTY);
  OS_CONSTANT(ENOTSOCK);
  OS_CONSTANT(ENOTSUP);
  OS_CONSTANT(ENOTTY);
  OS_CONSTANT(ENXIO);
  OS_CONSTANT(EOPNOTSUPP);
  OS_CONSTANT(EOVERFLOW);
  OS_CONSTANT(EPERM);
  OS_CONSTANT(EPIPE);
  OS_CONSTANT(EPROTO);
  OS_CONSTANT(EPROTONOSUPPORT);
  OS_CONSTANT(EPROTOTYPE);
  OS_CONSTANT(ERANGE);
  OS_CONSTANT(EROFS);
  OS_CONSTANT(ESPIPE);
  OS_CONSTANT(ESRCH);
  OS_CONSTANT(ESTALE);
  OS_CONSTANT(ETIME);
  OS_CONSTANT(ETIMEDOUT);
  OS_CONSTANT(ETXTBSY);
  OS_CONSTANT(EWOULDBLOCK);
  OS_CONSTANT(EXDEV);
  out << "},\"signals\":{";
  first = true;
  OS_CONSTANT(SIGHUP);
  OS_CONSTANT(SIGINT);
  OS_CONSTANT(SIGQUIT);
  OS_CONSTANT(SIGILL);
  OS_CONSTANT(SIGTRAP);
  OS_CONSTANT(SIGABRT);
  OS_CONSTANT(SIGIOT);
  OS_CONSTANT(SIGBUS);
  OS_CONSTANT(SIGFPE);
  OS_CONSTANT(SIGKILL);
  OS_CONSTANT(SIGUSR1);
  OS_CONSTANT(SIGSEGV);
  OS_CONSTANT(SIGUSR2);
  OS_CONSTANT(SIGPIPE);
  OS_CONSTANT(SIGALRM);
  OS_CONSTANT(SIGTERM);
  OS_CONSTANT(SIGCHLD);
#ifdef SIGSTKFLT
  OS_CONSTANT(SIGSTKFLT);
#endif
  OS_CONSTANT(SIGCONT);
  OS_CONSTANT(SIGSTOP);
  OS_CONSTANT(SIGTSTP);
  OS_CONSTANT(SIGTTIN);
  OS_CONSTANT(SIGTTOU);
  OS_CONSTANT(SIGURG);
  OS_CONSTANT(SIGXCPU);
  OS_CONSTANT(SIGXFSZ);
  OS_CONSTANT(SIGVTALRM);
  OS_CONSTANT(SIGPROF);
  OS_CONSTANT(SIGWINCH);
  OS_CONSTANT(SIGIO);
  OS_CONSTANT(SIGPOLL);
  OS_CONSTANT(SIGPWR);
  OS_CONSTANT(SIGSYS);
  out << "},\"dlopen\":{";
  first = true;
  OS_CONSTANT(RTLD_LAZY);
  OS_CONSTANT(RTLD_NOW);
  OS_CONSTANT(RTLD_GLOBAL);
  OS_CONSTANT(RTLD_LOCAL);
#ifdef RTLD_DEEPBIND
  OS_CONSTANT(RTLD_DEEPBIND);
#endif
  out << "}}";
#undef OS_CONSTANT
  info.GetReturnValue().Set(out.str());
}

static void get_nprocs(JQFunctionInfo &info) {
  info.GetReturnValue().Set(::get_nprocs());
}

static void available_parallelism(JQFunctionInfo &info) {
  cpu_set_t cpus;
  CPU_ZERO(&cpus);
  if (sched_getaffinity(0, sizeof(cpus), &cpus) == 0 && CPU_COUNT(&cpus) > 0) {
    info.GetReturnValue().Set(CPU_COUNT(&cpus));
  } else {
    info.GetReturnValue().Set(::get_nprocs());
  }
}

static void uname_field(JQFunctionInfo &info) {
  struct utsname value;
  if (uname(&value) != 0) {
    info.GetReturnValue().ThrowInternalError(strerror(errno));
    return;
  }
  // Return the fields together so JavaScript can choose the requested value.
  info.GetReturnValue().Set(std::string(value.sysname) + "\n" + value.release +
                            "\n" + value.version + "\n" + value.machine);
}

static void memory_info(JQFunctionInfo &info) {
  struct sysinfo value;
  if (sysinfo(&value) != 0) {
    info.GetReturnValue().ThrowInternalError(strerror(errno));
    return;
  }
  info.GetReturnValue().Set(
      std::to_string(static_cast<double>(value.totalram) * value.mem_unit) +
      "\n" +
      std::to_string(static_cast<double>(value.freeram) * value.mem_unit));
}

static void uptime(JQFunctionInfo &info) {
  struct sysinfo value;
  if (sysinfo(&value) != 0) {
    info.GetReturnValue().ThrowInternalError(strerror(errno));
    return;
  }
  info.GetReturnValue().Set(static_cast<double>(value.uptime));
}

static void loadavg(JQFunctionInfo &info) {
  double values[3];
  if (getloadavg(values, 3) != 3) {
    info.GetReturnValue().ThrowInternalError("Unable to read load averages");
    return;
  }
  info.GetReturnValue().Set(std::to_string(values[0]) + "\n" +
                            std::to_string(values[1]) + "\n" +
                            std::to_string(values[2]));
}

static void homedir(JQFunctionInfo &info) {
  const char *home = getenv("HOME");
  if (!home || !*home) {
    struct passwd *user = getpwuid(getuid());
    home = user ? user->pw_dir : nullptr;
  }
  if (!home || !*home) {
    info.GetReturnValue().ThrowInternalError(
        "Unable to determine home directory");
    return;
  }
  info.GetReturnValue().Set(home);
}

static void tmpdir(JQFunctionInfo &info) {
  const char *value = getenv("TMPDIR");
  if (!value || !*value)
    value = getenv("TMP");
  if (!value || !*value)
    value = getenv("TEMP");
  info.GetReturnValue().Set(value && *value ? value : "/tmp");
}

static void hostname(JQFunctionInfo &info) {
  struct utsname value;
  if (uname(&value) != 0) {
    info.GetReturnValue().ThrowInternalError(strerror(errno));
    return;
  }
  info.GetReturnValue().Set(value.nodename);
}

static void arch(JQFunctionInfo &info) {
#if defined(__aarch64__)
  info.GetReturnValue().Set("arm64");
#elif defined(__arm__)
  info.GetReturnValue().Set("arm");
#elif defined(__x86_64__)
  info.GetReturnValue().Set("x64");
#elif defined(__i386__)
  info.GetReturnValue().Set("ia32");
#elif defined(__mips__) && defined(__MIPSEL__) && defined(__mips64)
  info.GetReturnValue().Set("mips64el");
#elif defined(__mips__) && defined(__MIPSEL__)
  info.GetReturnValue().Set("mipsel");
#elif defined(__mips__) && !defined(__mips64)
  info.GetReturnValue().Set("mips");
#elif defined(__riscv) && __riscv_xlen == 64
  info.GetReturnValue().Set("riscv64");
#elif defined(__s390x__)
  info.GetReturnValue().Set("s390x");
#elif defined(__powerpc64__)
  info.GetReturnValue().Set("ppc64");
#else
  info.GetReturnValue().ThrowInternalError(
      "Unsupported processor architecture");
#endif
}

static int module_init(JSContext *ctx, JSModuleDef *module) {
  try {
    auto env = JQModuleEnv::CreateModule(ctx, module, "dictpenlib_os");
    auto function = JQFunctionTemplate::New(env, "get_nprocs");
    function->setFunc(get_nprocs);
    JSValue value = function->GetFunction();
    if (JS_IsException(value)) {
      env->setModuleExportFailed();
      return -1;
    }
    env->setModuleExport("get_nprocs", value);
    auto archFunction = JQFunctionTemplate::New(env, "arch");
    archFunction->setFunc(arch);
    JSValue archValue = archFunction->GetFunction();
    if (JS_IsException(archValue)) {
      env->setModuleExportFailed();
      return -1;
    }
    env->setModuleExport("arch", archValue);
    const struct {
      const char *name;
      void (*callback)(JQFunctionInfo &);
    } functions[] = {{"available_parallelism", available_parallelism},
                     {"uname_field", uname_field},
                     {"memory_info", memory_info},
                     {"uptime", uptime},
                     {"loadavg", loadavg},
                     {"homedir", homedir},
                     {"tmpdir", tmpdir},
                     {"hostname", hostname},
                     {"constants_json", constants_json},
                     {"get_priority", get_priority},
                     {"set_priority", set_priority},
                     {"user_info", user_info},
                     {"network_interfaces", network_interfaces}};
    for (const auto &entry : functions) {
      auto fn = JQFunctionTemplate::New(env, entry.name);
      fn->setFunc(entry.callback);
      JSValue fnValue = fn->GetFunction();
      if (JS_IsException(fnValue)) {
        env->setModuleExportFailed();
        return -1;
      }
      env->setModuleExport(entry.name, fnValue);
    }
    env->setModuleExportDone(JS_UNDEFINED, exports);
    return 0;
  } catch (const std::exception &error) {
    JS_ThrowInternalError(ctx, "%s", error.what());
    return -1;
  }
}

DEF_MODULE_LOAD_FUNC_EXPORT(dictpenlib_os, module_init, exports)

} // namespace dictpenlib_os

extern "C" JQUICK_EXPORT void custom_init_jsapis() {
  registerCModuleLoader("dictpenlib_os",
                        &dictpenlib_os::dictpenlib_os_module_load);
}