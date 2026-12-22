#include "plain.hpp"
#include <algorithm>
#include <arpa/inet.h>
#include <cerrno>
#include <chrono>
#include <new>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

namespace dictpen::network {
namespace {
using Clock = std::chrono::steady_clock;
using Ms = std::chrono::milliseconds;
constexpr std::size_t maxBytes = 8 * 1024 * 1024;
constexpr std::size_t udpMax = 65507;
constexpr std::size_t tcpChunk = 16384;
bool validTime(int ms) { return ms > 0 && ms <= 120000; }

struct Deadline {
    Clock::time_point end;
    const std::atomic_bool* cancel;

    const char* check() const {
        if (cancel && cancel->load(std::memory_order_relaxed)) return "ECANCELED";
        return Clock::now() >= end ? "ETIMEDOUT" : nullptr;
    }

    const char* wait(int fd, short events) const {
        pollfd item{fd, events, 0};
        for (;;) {
            if (auto error = check()) return error;
            auto left = std::chrono::duration_cast<Ms>(end - Clock::now()).count();
            int n = ::poll(&item, 1, static_cast<int>(std::clamp<Ms::rep>(left, 1, 40)));
            // POLLHUP may still have buffered bytes; let recv decide EOF.
            if (n > 0) return item.revents & POLLNVAL ? "ENET" : check();
            if (n < 0 && errno != EINTR) return "ENET";
        }
    }
};
} // namespace

void PlainSocket::close() {
    if (fd_ >= 0) ::close(fd_);
    fd_ = -1;
}

std::string PlainSocket::connect(const std::string& host, int port, bool udp, int timeoutMs,
                                 const std::atomic_bool* cancel) {
    close();
    if (!validTime(timeoutMs) || port < 1 || port > 65535 || host.size() >= INET6_ADDRSTRLEN ||
        host.find('\0') != host.npos) return "EINVAL";
    Deadline deadline{Clock::now() + Ms(timeoutMs), cancel};
    sockaddr_in v4{};
    sockaddr_in6 v6{};
    const sockaddr* addr;
    socklen_t length;
    if (inet_pton(AF_INET, host.c_str(), &v4.sin_addr) == 1) {
        v4.sin_family = AF_INET;
        v4.sin_port = htons(port);
        addr = reinterpret_cast<const sockaddr*>(&v4);
        length = sizeof(v4);
    } else if (inet_pton(AF_INET6, host.c_str(), &v6.sin6_addr) == 1) {
        v6.sin6_family = AF_INET6;
        v6.sin6_port = htons(port);
        addr = reinterpret_cast<const sockaddr*>(&v6);
        length = sizeof(v6);
    } else return "EINVAL";
    if (auto error = deadline.check()) return error;
    int fd = ::socket(addr->sa_family, (udp ? SOCK_DGRAM : SOCK_STREAM) | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if (fd < 0) return errno == EAFNOSUPPORT ? "EUNSUPPORTED" : "ENET";
    if (::connect(fd, addr, length) < 0) {
        if (errno != EINPROGRESS) { ::close(fd); return "ECONNECT"; }
        if (auto error = deadline.wait(fd, POLLOUT)) { ::close(fd); return error; }
        int status = 0;
        socklen_t size = sizeof(status);
        if (::getsockopt(fd, SOL_SOCKET, SO_ERROR, &status, &size) < 0 || status) {
            ::close(fd);
            return "ECONNECT";
        }
    }
    fd_ = fd;
    udp_ = udp;
    return {};
}

std::string PlainSocket::write(const std::string& data, int timeoutMs, const std::atomic_bool* cancel) {
    if (fd_ < 0) return "ECLOSED";
    if (!validTime(timeoutMs)) return "EINVAL";
    if (data.size() > (udp_ ? udpMax : maxBytes)) return "ETOOBIG";
    Deadline deadline{Clock::now() + Ms(timeoutMs), cancel};
    std::size_t sent = 0;
    for (;;) {
        if (auto error = deadline.check()) {
            if (sent) close(); // A partially sent TCP message must not be replayed on this stream.
            return error;
        }
        if (!udp_ && sent == data.size()) return {};
        auto count = udp_ ? data.size() : std::min(tcpChunk, data.size() - sent);
        auto n = ::send(fd_, data.data() + sent, count, MSG_NOSIGNAL);
        if (n < 0) {
            if (errno == EINTR) continue;
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                if (auto error = deadline.wait(fd_, POLLOUT)) { if (sent) close(); return error; }
                continue;
            }
            if (udp_ && errno == EMSGSIZE) return "ETOOBIG";
            close();
            return "ENET";
        }
        if (udp_) return static_cast<std::size_t>(n) == count ? "" : "ENET";
        if (!n) { close(); return "ENET"; }
        sent += static_cast<std::size_t>(n);
        if (sent == data.size()) return {};
    }
}

std::string PlainSocket::read(std::size_t limit, std::string& data, int timeoutMs, const std::atomic_bool* cancel) {
    data.clear();
    if (fd_ < 0) return "ECLOSED";
    if (!validTime(timeoutMs) || !limit || limit > maxBytes) return "EINVAL";
    Deadline deadline{Clock::now() + Ms(timeoutMs), cancel};
    std::string buffer;
    try { buffer.resize(std::min(limit, udp_ ? udpMax : tcpChunk)); }
    catch (const std::bad_alloc&) { return "ENOMEM"; }
    for (;;) {
        if (auto error = deadline.check()) return error;
        // Linux MSG_TRUNC reports the original datagram length, not bytes copied.
        auto n = ::recv(fd_, buffer.data(), buffer.size(), udp_ ? MSG_TRUNC : 0);
        if (n < 0) {
            if (errno == EINTR) continue;
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                if (auto error = deadline.wait(fd_, POLLIN)) return error;
                continue;
            }
            close();
            return "ENET";
        }
        if (static_cast<std::size_t>(n) > buffer.size()) return "ETOOBIG";
        if (!n && !udp_) close();
        buffer.resize(static_cast<std::size_t>(n));
        data.swap(buffer);
        return {};
    }
}
} // namespace dictpen::network
