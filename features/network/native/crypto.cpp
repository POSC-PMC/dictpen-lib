#include "crypto.hpp"
#include <memory>
#include <string_view>

// OpenSSL 1.1 public C ABI. The firmware exports libcrypto without development headers.
extern "C" {
struct evp_md_st;
struct evp_cipher_st;
struct evp_cipher_ctx_st;
struct engine_st;
int RAND_bytes(unsigned char*, int);
void OPENSSL_cleanse(void*, std::size_t);
const evp_md_st* EVP_sha1();
const evp_md_st* EVP_sha256();
const evp_md_st* EVP_sha384();
const evp_md_st* EVP_sha512();
int EVP_Digest(const void*, std::size_t, unsigned char*, unsigned int*, const evp_md_st*, engine_st*);
unsigned char* HMAC(const evp_md_st*, const void*, int, const unsigned char*, std::size_t,
                    unsigned char*, unsigned int*);
const evp_cipher_st* EVP_aes_256_gcm();
evp_cipher_ctx_st* EVP_CIPHER_CTX_new();
void EVP_CIPHER_CTX_free(evp_cipher_ctx_st*);
int EVP_CIPHER_CTX_ctrl(evp_cipher_ctx_st*, int, int, void*);
int EVP_CipherInit_ex(evp_cipher_ctx_st*, const evp_cipher_st*, engine_st*, const unsigned char*,
                      const unsigned char*, int);
int EVP_CipherUpdate(evp_cipher_ctx_st*, unsigned char*, int*, const unsigned char*, int);
int EVP_CipherFinal_ex(evp_cipher_ctx_st*, unsigned char*, int*);
}

namespace dictpen::network {
namespace {
using std::string;
constexpr std::size_t maxSize = 1024 * 1024;
constexpr int tagSize = 16;
constexpr int getTag = 0x10, setTag = 0x11; // EVP_CTRL_GCM_GET_TAG / SET_TAG

const unsigned char* bytes(const string& s) {
    return reinterpret_cast<const unsigned char*>(s.data());
}

bool websocketChallenge(std::string_view data) {
    return data.size() == 60 && data.substr(22) == "==258EAFA5-E914-47DA-95CA-C5AB0DC85B11" &&
           data.substr(0, 22).find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/") == data.npos;
}

const char* gcm(bool seal, const string& data, const string& key, const string& iv,
                const string& aad, string& tmp) {
    if (key.size() != 32 || iv.size() != 12 || (!seal && data.size() < tagSize)) return "EINVAL";
    const int n = static_cast<int>(data.size()) - (seal ? 0 : tagSize);
    std::unique_ptr<evp_cipher_ctx_st, decltype(&EVP_CIPHER_CTX_free)> owner(EVP_CIPHER_CTX_new(), EVP_CIPHER_CTX_free);
    auto* ctx = owner.get();
    if (!ctx) return "ENOMEM";
    // GCM's default IV length is 96 bits. Keep unverified plaintext private until Final succeeds.
    tmp.resize(n + tagSize);
    auto* out = reinterpret_cast<unsigned char*>(tmp.data());
    int written = 0, extra = 0;
    if (EVP_CipherInit_ex(ctx, EVP_aes_256_gcm(), nullptr, bytes(key), bytes(iv), seal) != 1 ||
        (!aad.empty() && EVP_CipherUpdate(ctx, nullptr, &extra, bytes(aad), static_cast<int>(aad.size())) != 1) ||
        EVP_CipherUpdate(ctx, out, &written, bytes(data), n) != 1 || written != n) return "ECRYPTO";
    if (!seal && EVP_CIPHER_CTX_ctrl(ctx, setTag, tagSize, const_cast<char*>(data.data() + n)) != 1)
        return "ECRYPTO";
    if (EVP_CipherFinal_ex(ctx, out + written, &extra) != 1) return seal ? "ECRYPTO" : "EAUTH";
    if (extra != 0) return "ECRYPTO";
    if (seal && EVP_CIPHER_CTX_ctrl(ctx, getTag, tagSize, out + n) != 1) return "ECRYPTO";
    if (!seal) tmp.resize(n);
    return nullptr;
}

const char* run(const string& op, const string& data, const string& key, const string& iv,
                const string& aad, std::size_t count, string& tmp) {
    if (data.size() > maxSize + (op == "open" ? tagSize : 0) || key.size() > maxSize ||
        aad.size() > maxSize || iv.size() > maxSize || count > maxSize) return "ETOOBIG";
    if (op == "seal" || op == "open") return gcm(op == "seal", data, key, iv, aad, tmp);
    if (op == "random") {
        if (!count) return "EINVAL";
        tmp.resize(count);
        return RAND_bytes(reinterpret_cast<unsigned char*>(tmp.data()), static_cast<int>(count)) == 1 ? nullptr : "ECRYPTO";
    }
    const evp_md_st* md;
    unsigned expected;
    if (op == "sha256" || op == "hmac256") { md = EVP_sha256(); expected = 32; }
    else if (op == "sha384") { md = EVP_sha384(); expected = 48; }
    else if (op == "sha512") { md = EVP_sha512(); expected = 64; }
    else if (op == "sha1" && websocketChallenge(data)) { md = EVP_sha1(); expected = 20; }
    else return "EINVAL";
    if (!md) return "ECRYPTO";
    tmp.resize(64);
    auto* out = reinterpret_cast<unsigned char*>(tmp.data());
    unsigned length = 0;
    const bool ok = op == "hmac256"
        ? HMAC(md, key.data(), static_cast<int>(key.size()), bytes(data), data.size(), out, &length) != nullptr
        : EVP_Digest(data.data(), data.size(), out, &length, md, nullptr) == 1;
    if (!ok || length != expected) return "ECRYPTO";
    tmp.resize(length);
    return nullptr;
}
} // namespace

std::string crypto(const std::string& op, const std::string& data, const std::string& key,
                   const std::string& iv, const std::string& aad, std::size_t count,
                   std::string& output) {
    std::string tmp;
    const char* error;
    try { error = run(op, data, key, iv, aad, count, tmp); }
    catch (const std::bad_alloc&) { error = "ENOMEM"; }
    if (error) {
        if (!tmp.empty()) OPENSSL_cleanse(tmp.data(), tmp.size());
        output.clear();
        return error;
    }
    output.swap(tmp);
    return {};
}
} // namespace dictpen::network
