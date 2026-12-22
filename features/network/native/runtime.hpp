#pragma once
#include <curl/curl.h>

namespace dictpen::network {
// Older libcurl builds cannot initialize concurrently from the two workers.
inline bool curlReady() {
    struct Runtime {
        CURLcode status = curl_global_init(CURL_GLOBAL_DEFAULT);
        ~Runtime() { if (status == CURLE_OK) curl_global_cleanup(); }
    };
    static Runtime runtime;
    return runtime.status == CURLE_OK;
}
}
