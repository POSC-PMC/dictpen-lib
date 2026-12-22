#include "transport.hpp"
#include "runtime.hpp"
#include "client_identity.hpp"
#include <memory>
#include <string_view>

namespace dictpen::network {
namespace {
constexpr std::size_t maxBody = 8 * 1024 * 1024;
constexpr std::size_t maxHeaders = 32 * 1024;

Response failed(const char* error) { return {0, {}, error, {}}; }

bool hasControl(std::string_view value) {
    for (unsigned char c : value) if (c < 32 || c == 127) return true;
    return false;
}

bool valid(const Request& r) {
    if (r.timeoutMs < 1 || r.timeoutMs > 120000 || !r.maxBytes || r.maxBytes > maxBody ||
        r.body.size() > maxBody || r.caFile.size() > 4096 || hasControl(r.caFile) ||
        (r.method != "POST" && (r.method != "GET" || !r.body.empty()))) return false;
    const std::string_view url(r.url);
    if (url.size() > 8192 || url.substr(0, 8) != "https://" || hasControl(url) ||
        url.find_first_of(" \\#") != url.npos) return false;
    const auto rest = url.substr(8);
    const auto authority = rest.substr(0, rest.find_first_of("/?"));
    if (authority.empty() || authority.front() == ':' || authority.find('@') != authority.npos) return false;
    if (r.headers.size() > 128) return false;
    std::size_t remaining = maxHeaders;
    for (const auto& [key, value] : r.headers) {
        if (key.empty() || key.size() > 256 || value.size() > maxHeaders ||
            key.size() + value.size() + 4 > remaining || hasControl(value)) return false;
        remaining -= key.size() + value.size() + 4;
        if (key.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&'*+-.^_`|~") != key.npos)
            return false;
        for (const char* reserved : {"Host", "Content-Length", "Transfer-Encoding", "Connection", "Expect", "Upgrade", "Trailer"})
            if (curl_strequal(key.c_str(), reserved)) return false;
    }
    return true;
}

struct Transfer {
    const Request& request;
    Response response{};
    std::size_t remaining = maxHeaders;
    std::size_t received = 0;
    const char* error = nullptr;
    bool canceled() const { return request.cancel && request.cancel->load(std::memory_order_relaxed); }
    std::size_t abort(const char* code) { error = code; return 0; }
};

int progress(void* data, curl_off_t, curl_off_t, curl_off_t, curl_off_t) {
    return static_cast<Transfer*>(data)->canceled() ? 1 : 0;
}

// libcurl supplies size=1 and count bytes. No exceptions may unwind through libcurl.
std::size_t writeBody(char* data, std::size_t, std::size_t count, void* context) {
    auto& t = *static_cast<Transfer*>(context);
    if (!count) return 0;
    if (t.canceled()) return t.abort("ECANCELED");
    if (count > t.request.maxBytes - t.received) return t.abort("ETOOBIG");
    t.received += count;
    try {
        if (!t.request.onChunk) t.response.body.append(data, count);
        else if (!t.request.onChunk(data, count)) return t.abort("ECANCELED");
    } catch (const std::bad_alloc&) { return t.abort("ENOMEM"); }
    catch (...) { return t.abort("EIO"); }
    return count;
}

std::size_t writeHeader(char* data, std::size_t, std::size_t count, void* context) {
    auto& t = *static_cast<Transfer*>(context);
    if (count > t.remaining) return t.abort("ETOOBIG");
    t.remaining -= count;
    std::string_view line(data, count);
    auto& headers = t.response.headers;
    if (line.substr(0, 5) == "HTTP/") headers.clear(); // discard interim 1xx headers
    else if (const auto colon = line.find(':'); colon != line.npos) {
        if (headers.size() >= 128) return t.abort("ETOOBIG");
        auto value = line.substr(colon + 1);
        while (!value.empty() && (value.front() == ' ' || value.front() == '\t')) value.remove_prefix(1);
        while (!value.empty() && (value.back() == '\r' || value.back() == '\n')) value.remove_suffix(1);
        try { headers.emplace_back(line.substr(0, colon), value); }
        catch (...) { return t.abort("ENOMEM"); }
    }
    return count;
}

const char* describe(CURLcode result) {
    switch (result) {
    case CURLE_URL_MALFORMAT: return "EINVAL";
    case CURLE_OPERATION_TIMEDOUT: return "ETIMEDOUT";
    case CURLE_SSL_CACERT_BADFILE:
    case CURLE_SSL_CERTPROBLEM:
    case CURLE_PEER_FAILED_VERIFICATION:
    case CURLE_SSL_CONNECT_ERROR: return "ETLS";
    case CURLE_COULDNT_RESOLVE_HOST: return "EDNS";
    case CURLE_COULDNT_CONNECT: return "ECONNECT";
    case CURLE_OUT_OF_MEMORY: return "ENOMEM";
    case CURLE_FILESIZE_EXCEEDED: return "ETOOBIG";
    case CURLE_ABORTED_BY_CALLBACK: return "ECANCELED";
    default: return "ENET";
    }
}
} // namespace

Response perform(const Request& r) try {
    if (!curlReady()) return failed("EUNSUPPORTED");
    if (!valid(r)) return failed("EINVAL");
    Transfer transfer{r};
    if (transfer.canceled()) return failed("ECANCELED");
    const auto* info = curl_version_info(CURLVERSION_FIRST);
    if (!info || !(info->features & CURL_VERSION_ASYNCHDNS) || !(info->features & CURL_VERSION_SSL))
        return failed("EUNSUPPORTED");

    std::unique_ptr<curl_slist, decltype(&curl_slist_free_all)> headers(nullptr, curl_slist_free_all);
    for (const auto& [name, value] : r.headers) {
        const auto line = name + (value.empty() ? ";" : ": " + value);
        auto* next = curl_slist_append(headers.get(), line.c_str());
        if (!next) return failed("ENOMEM");
        headers.release();
        headers.reset(next);
    }
    std::unique_ptr<CURL, decltype(&curl_easy_cleanup)> handle(curl_easy_init(), curl_easy_cleanup);
    if (!handle) return failed("ENOMEM");
    if (auto error = clientIdentity(handle.get(), *info, r.clientCert, r.clientKey)) return failed(error);
    const auto set = [&](CURLoption key, auto value) { return curl_easy_setopt(handle.get(), key, value) == CURLE_OK; };
    if (!set(CURLOPT_URL, r.url.c_str()) || !set(CURLOPT_FOLLOWLOCATION, 0L) || !set(CURLOPT_PROXY, "") ||
        !set(CURLOPT_NOSIGNAL, 1L) || !set(CURLOPT_TIMEOUT_MS, static_cast<long>(r.timeoutMs)) ||
        !set(CURLOPT_SSL_VERIFYPEER, 1L) || !set(CURLOPT_SSL_VERIFYHOST, 2L) ||
        (!r.caFile.empty() && !set(CURLOPT_CAINFO, r.caFile.c_str())) ||
        !set(CURLOPT_HTTPHEADER, headers.get()) || !set(CURLOPT_MAXFILESIZE_LARGE, static_cast<curl_off_t>(r.maxBytes)) ||
        !set(CURLOPT_WRITEFUNCTION, &writeBody) || !set(CURLOPT_WRITEDATA, &transfer) ||
        !set(CURLOPT_HEADERFUNCTION, &writeHeader) || !set(CURLOPT_HEADERDATA, &transfer) ||
        !set(CURLOPT_XFERINFOFUNCTION, &progress) || !set(CURLOPT_XFERINFODATA, &transfer) || !set(CURLOPT_NOPROGRESS, 0L))
        return failed("EUNSUPPORTED");
    if (r.method == "POST" && (!set(CURLOPT_POSTFIELDSIZE, static_cast<long>(r.body.size())) ||
                              !set(CURLOPT_POSTFIELDS, r.body.c_str()))) return failed("EUNSUPPORTED");
    const auto result = curl_easy_perform(handle.get());
    if (transfer.canceled()) return failed("ECANCELED");
    if (transfer.error) return failed(transfer.error);
    // libcurl 8.18/OpenSSL can report mismatched in-memory keys as code 43.
    if (result == CURLE_BAD_FUNCTION_ARGUMENT && !r.clientCert.empty()) return failed("ETLS");
    if (result != CURLE_OK) return failed(describe(result));
    long status = 0;
    if (curl_easy_getinfo(handle.get(), CURLINFO_RESPONSE_CODE, &status) != CURLE_OK || status < 100 || status > 599)
        return failed("ENET");
    transfer.response.status = static_cast<int>(status);
    return std::move(transfer.response);
} catch (const std::bad_alloc&) { return failed("ENOMEM"); }
} // namespace dictpen::network
