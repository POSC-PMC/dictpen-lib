#include "tls.hpp"
#include <algorithm>
#include <arpa/inet.h>
#include <cerrno>
#include <chrono>
#include "runtime.hpp"
#include "client_identity.hpp"
#include <memory>
#include <poll.h>
#include <string_view>

namespace dictpen::network {
namespace {
using Clock = std::chrono::steady_clock;
using Ms = std::chrono::milliseconds;
constexpr std::size_t chunk = 16384;

bool validTime(int ms) { return ms > 0 && ms <= 120000; }

bool validHost(const std::string& host) {
    if (host.empty() || host.size() > 253 || host.find('\0') != host.npos) return false;
    if (host.find(':') != host.npos) {
        in6_addr addr{};
        return inet_pton(AF_INET6, host.c_str(), &addr) == 1;
    }
    if (host.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-") != host.npos)
        return false;
    std::string_view rest(host);
    for (;;) {
        const auto dot = rest.find('.');
        const auto label = rest.substr(0, dot);
        if (label.empty() || label.size() > 63 || label.front() == '-' || label.back() == '-') return false;
        if (dot == rest.npos) return true;
        rest.remove_prefix(dot + 1);
    }
}

struct Deadline {
    Clock::time_point end;
    const std::atomic_bool* cancel;
    const char* error() const {
        if (cancel && cancel->load(std::memory_order_relaxed)) return "ECANCELED";
        return Clock::now() >= end ? "ETIMEDOUT" : nullptr;
    }
    const char* wait(int fd, short events) const {
        pollfd p{fd, events, 0};
        while (true) {
            if (auto err = error()) return err;
            const auto left = std::chrono::duration_cast<Ms>(end - Clock::now()).count();
            int rc = poll(&p, 1, static_cast<int>(std::clamp<Ms::rep>(left, 1, 40)));
            if (rc > 0) return (p.revents & POLLNVAL) ? "ENET" : nullptr;
            if (rc < 0 && errno != EINTR) return "ENET";
        }
    }
};

int progress(void* context, curl_off_t, curl_off_t, curl_off_t, curl_off_t) {
    return static_cast<Deadline*>(context)->error() ? 1 : 0;
}

const char* failure(CURLcode code) {
    switch (code) {
    case CURLE_OPERATION_TIMEDOUT: return "ETIMEDOUT";
    case CURLE_SSL_CACERT_BADFILE:
    case CURLE_SSL_CERTPROBLEM:
    case CURLE_PEER_FAILED_VERIFICATION:
    case CURLE_SSL_CONNECT_ERROR: return "ETLS";
    case CURLE_COULDNT_RESOLVE_HOST: return "EDNS";
    case CURLE_COULDNT_CONNECT: return "ECONNECT";
    case CURLE_OUT_OF_MEMORY: return "ENOMEM";
    default: return "ENET";
    }
}
} // namespace

TlsSocket::TlsSocket() = default;
TlsSocket::~TlsSocket() { close(); }

void TlsSocket::close() {
    if (handle_) curl_easy_cleanup(handle_);
    handle_ = nullptr;
    fd_ = -1;
}

std::string TlsSocket::connect(const std::string& host, int port, const std::string& caFile,
                               int timeoutMs, const std::atomic_bool* cancel,
                               const std::string& clientCert, const std::string& clientKey) try {
    close();
    if (!validHost(host) || port < 1 || port > 65535 || !validTime(timeoutMs) || caFile.size() > 4096 ||
        std::any_of(caFile.begin(), caFile.end(), [](unsigned char c) { return c < 32 || c == 127; }))
        return "EINVAL";
    Deadline deadline{Clock::now() + Ms(timeoutMs), cancel};
    if (auto err = deadline.error()) return err;
    if (!curlReady()) return "EUNSUPPORTED";
    const auto* info = curl_version_info(CURLVERSION_FIRST);
    if (!info || !(info->features & CURL_VERSION_ASYNCHDNS) || !(info->features & CURL_VERSION_SSL) ||
        !info->ssl_version || std::string_view(info->ssl_version).find("OpenSSL/") != 0) return "EUNSUPPORTED";
    std::unique_ptr<CURL, decltype(&curl_easy_cleanup)> easy(curl_easy_init(), curl_easy_cleanup);
    if (!easy) return "ENOMEM";
    if (auto error = clientIdentity(easy.get(), *info, clientCert, clientKey)) return error;
    const auto authority = host.find(':') == host.npos ? host : "[" + host + "]";
    const auto url = "https://" + authority + ":" + std::to_string(port) + "/";
    const auto set = [&](CURLoption opt, auto value) { return curl_easy_setopt(easy.get(), opt, value) == CURLE_OK; };
    // The caller owns the application protocol; never negotiate HTTP/2 on its behalf.
    if (!set(CURLOPT_URL, url.c_str()) || !set(CURLOPT_CONNECT_ONLY, 1L) || !set(CURLOPT_SSL_ENABLE_ALPN, 0L) ||
        !set(CURLOPT_PROXY, "") || !set(CURLOPT_FOLLOWLOCATION, 0L) || !set(CURLOPT_NOSIGNAL, 1L) ||
        !set(CURLOPT_SSL_VERIFYPEER, 1L) || !set(CURLOPT_SSL_VERIFYHOST, 2L) ||
        (!caFile.empty() && !set(CURLOPT_CAINFO, caFile.c_str())) ||
        !set(CURLOPT_TIMEOUT_MS, static_cast<long>(timeoutMs)) || !set(CURLOPT_NOPROGRESS, 0L) ||
        !set(CURLOPT_XFERINFOFUNCTION, &progress) || !set(CURLOPT_XFERINFODATA, &deadline)) return "EUNSUPPORTED";
    const auto rc = curl_easy_perform(easy.get());
    if (auto err = deadline.error()) return err;
    if (rc == CURLE_BAD_FUNCTION_ARGUMENT && !clientCert.empty()) return "ETLS";
    if (rc != CURLE_OK) return failure(rc);
    if (!set(CURLOPT_NOPROGRESS, 1L) || !set(CURLOPT_XFERINFODATA, static_cast<void*>(nullptr))) return "EUNSUPPORTED";
    curl_socket_t fd = CURL_SOCKET_BAD;
    if (curl_easy_getinfo(easy.get(), CURLINFO_ACTIVESOCKET, &fd) != CURLE_OK || fd == CURL_SOCKET_BAD) return "ENET";
    fd_ = fd;
    handle_ = easy.release();
    return {};
} catch (const std::bad_alloc&) { return "ENOMEM"; }

std::string TlsSocket::write(const std::string& data, int timeoutMs, const std::atomic_bool* cancel) {
    if (!handle_) return "ECLOSED";
    if (!validTime(timeoutMs)) return "EINVAL";
    Deadline deadline{Clock::now() + Ms(timeoutMs), cancel};
    if (auto err = deadline.error()) return err;
    std::size_t pos = 0;
    while (pos < data.size()) {
        // After a partial send the caller cannot safely replay the whole message.
        if (auto err = deadline.error()) { close(); return err; }
        std::size_t sent = 0;
        const auto rc = curl_easy_send(handle_, data.data() + pos, std::min(chunk, data.size() - pos), &sent);
        if (rc == CURLE_AGAIN) {
            if (auto err = deadline.wait(fd_, POLLOUT)) { close(); return err; }
        } else if (rc != CURLE_OK || !sent) {
            close();
            return failure(rc);
        } else pos += sent;
    }
    return {};
}

std::string TlsSocket::read(std::size_t limit, std::string& data, int timeoutMs, const std::atomic_bool* cancel) {
    data.clear();
    if (!handle_) return "ECLOSED";
    if (!validTime(timeoutMs) || !limit) return "EINVAL";
    Deadline deadline{Clock::now() + Ms(timeoutMs), cancel};
    std::string buffer;
    try { buffer.resize(std::min(limit, chunk)); } catch (const std::bad_alloc&) { return "ENOMEM"; }
    while (true) {
        if (auto err = deadline.error()) return err;
        std::size_t count = 0;
        // Drain any decrypted bytes already buffered by OpenSSL before polling.
        const auto rc = curl_easy_recv(handle_, buffer.data(), buffer.size(), &count);
        if (rc == CURLE_AGAIN) {
            if (auto err = deadline.wait(fd_, POLLIN)) return err;
            continue;
        }
        if (rc != CURLE_OK || !count) close();
        if (rc != CURLE_OK) return failure(rc);
        buffer.resize(count);
        data.swap(buffer);
        return {};
    }
}
} // namespace dictpen::network
