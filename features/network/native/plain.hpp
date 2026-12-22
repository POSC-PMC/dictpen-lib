#pragma once

#include <atomic>
#include <cstddef>
#include <string>

namespace dictpen::network {
// Serialize operations, including close. Only the cancel flag may change concurrently.
class PlainSocket {
public:
    PlainSocket() = default;
    ~PlainSocket() { close(); }
    PlainSocket(const PlainSocket&) = delete;
    PlainSocket& operator=(const PlainSocket&) = delete;
    std::string connect(const std::string& host, int port, bool udp, int timeoutMs, const std::atomic_bool* cancel);
    std::string write(const std::string& data, int timeoutMs, const std::atomic_bool* cancel);
    // Empty success is TCP EOF or one empty UDP packet. ETOOBIG consumes the oversized datagram.
    std::string read(std::size_t limit, std::string& data, int timeoutMs, const std::atomic_bool* cancel);
    void close();

private:
    int fd_ = -1;
    bool udp_ = false;
};
} // namespace dictpen::network
