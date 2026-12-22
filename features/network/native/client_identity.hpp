#pragma once
#include <curl/curl.h>
#include <string>
#include <string_view>

namespace dictpen::network {
// The TLS easy handle outlives connect(), so libcurl must own both PEM buffers.
inline const char* clientIdentity(CURL* handle, const curl_version_info_data& info,
                                  const std::string& cert, const std::string& key) {
    if (cert.empty() && key.empty()) return nullptr;
    if (cert.size() > 65536 || key.size() > 65536 || cert.find('\0') != cert.npos || key.find('\0') != key.npos ||
        cert.find("-----BEGIN CERTIFICATE-----") == cert.npos || key.find("PRIVATE KEY-----") == key.npos ||
        key.find("ENCRYPTED") != key.npos) return "EINVAL";
#if LIBCURL_VERSION_NUM >= 0x074700
    if (!info.ssl_version || std::string_view(info.ssl_version).find("OpenSSL/") != 0 ||
        info.version_num < 0x074700) return "EUNSUPPORTED";
    curl_blob chain{const_cast<char*>(cert.data()), cert.size(), CURL_BLOB_COPY};
    curl_blob secret{const_cast<char*>(key.data()), key.size(), CURL_BLOB_COPY};
    if (curl_easy_setopt(handle, CURLOPT_SSLCERTTYPE, "PEM") != CURLE_OK ||
        curl_easy_setopt(handle, CURLOPT_SSLKEYTYPE, "PEM") != CURLE_OK ||
        curl_easy_setopt(handle, CURLOPT_SSLCERT_BLOB, &chain) != CURLE_OK ||
        curl_easy_setopt(handle, CURLOPT_SSLKEY_BLOB, &secret) != CURLE_OK) return "EUNSUPPORTED";
    return nullptr;
#else
    (void)handle;
    (void)info;
    return "EUNSUPPORTED";
#endif
}
} // namespace dictpen::network
