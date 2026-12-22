#pragma once

#include <atomic>
#include <cstddef>
#include <functional>
#include <string>
#include <utility>
#include <vector>

namespace dictpen::network {
using Headers = std::vector<std::pair<std::string, std::string>>;

struct Request {
    std::string url, method = "GET", body, caFile;
    Headers headers;
    int timeoutMs = 10000;
    std::size_t maxBytes = 1048576;
    const std::atomic_bool* cancel = nullptr; // Caller owns until perform returns.
    // Worker-only borrowed bytes, valid until callback returns. False cancels delivery.
    std::function<bool(const char*, std::size_t)> onChunk{};
    std::string clientCert{}, clientKey{};
};

struct Response {
    int status = 0;
    std::string body, error;
    Headers headers;
};

// Blocking worker API. Body strings are byte sequences. Non-2xx is not a transport error.
Response perform(const Request& request);
} // namespace dictpen::network
