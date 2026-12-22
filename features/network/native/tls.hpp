#pragma once

#include <atomic>
#include <cstddef>
#include <string>

namespace dictpen::network {
// One owner thread. Other threads may only signal the per-operation cancel flag.
class TlsSocket {
public:
    TlsSocket();
    ~TlsSocket();
    TlsSocket(const TlsSocket&) = delete;
    TlsSocket& operator=(const TlsSocket&) = delete;
    std::string connect(const std::string& host, int port, const std::string& caFile,
                        int timeoutMs, const std::atomic_bool* cancel,
                        const std::string& clientCert = {}, const std::string& clientKey = {});
    std::string write(const std::string& data, int timeoutMs, const std::atomic_bool* cancel);
    // Success with an empty result means EOF. A read timeout does not close the socket.
    std::string read(std::size_t limit, std::string& data, int timeoutMs, const std::atomic_bool* cancel);
    void close();

private:
    void* handle_ = nullptr;
    int fd_ = -1;
};
} // namespace dictpen::network
