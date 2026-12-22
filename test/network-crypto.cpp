// g++ -std=c++17 test/network-crypto.cpp features/network/native/crypto.cpp -lcrypto -o build/net-ext/evp/check
#include "../features/network/native/crypto.hpp"
#include <cassert>
#include <iostream>
#include <string>

using dictpen::network::crypto;
using std::string;

static string hex(const string& bytes) {
    const char* digits = "0123456789abcdef";
    string out;
    for (unsigned char c : bytes) {
        out += digits[c >> 4];
        out += digits[c & 15];
    }
    return out;
}

int main() {
    constexpr size_t max = 1u << 20;
    string out;
    auto check = [&](const string& err, const string& op, const string& data = {},
                     const string& key = {}, const string& iv = {}, const string& aad = {}, size_t n = 0) {
        out = "old output";
        const auto result = crypto(op, data, key, iv, aad, n, out);
        assert(result == err);
        if (!err.empty()) assert(out.empty());
    };

    check("", "random", {}, {}, {}, {}, 32);
    assert(out.size() == 32);
    const string first = out;
    check("", "random", {}, {}, {}, {}, 32);
    assert(out.size() == 32 && out != first);
    check("EINVAL", "random");
    check("ETOOBIG", "random", {}, {}, {}, {}, max + 1);
    check("EINVAL", "unknown");
    check("ETOOBIG", "sha256", string(max + 1, 'a'));
    check("", "sha256", "abc");
    assert(hex(out) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    check("", "sha384", "abc");
    assert(hex(out) == "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed"
                       "8086072ba1e7cc2358baeca134c825a7");
    check("", "sha512", "abc");
    assert(hex(out) == "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a"
                       "2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f");
    // RFC 6455 section 1.3 and RFC 4231 case 1.
    check("", "sha1", "dGhlIHNhbXBsZSBub25jZQ==258EAFA5-E914-47DA-95CA-C5AB0DC85B11");
    assert(hex(out) == "b37a4f2cc0624f1690f64606cf385945b2bec4ea");
    check("EINVAL", "sha1", "abc");
    check("", "hmac256", "Hi There", string(20, '\x0b'));
    assert(hex(out) == "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");

    // AES-256-GCM known answers: zero key, 96-bit zero nonce, empty AAD.
    const string key(32, 0), iv(12, 0), plain(16, 0);
    check("", "seal", {}, key, iv);
    assert(hex(out) == "530f8afbc74536b9a963b4f1c4cb738b");
    const string empty = out;
    check("", "open", empty, key, iv);
    assert(out.empty());
    check("", "seal", plain, key, iv);
    assert(hex(out) == "cea7403d4d606b6e074ec5d3baf39d18d0d1c8a799996bf0265b98b5d48ab919");
    const string sealed = out;
    check("", "open", sealed, key, iv);
    assert(out == plain);
    check("EAUTH", "open", sealed, string(32, 1), iv);
    check("EAUTH", "open", sealed, key, string(12, 1));
    check("EAUTH", "open", sealed, key, iv, "unexpected");
    for (size_t i : {size_t(0), sealed.size() - 1}) {
        auto altered = sealed;
        altered[i] ^= 1;
        check("EAUTH", "open", altered, key, iv);
    }
    check("EINVAL", "seal", plain, string(31, 0), iv);
    check("EINVAL", "seal", plain, key, string(13, 0));
    check("EINVAL", "open", string(15, 0), key, iv);
    check("ETOOBIG", "seal", string(max + 1, 0), key, iv);
    check("ETOOBIG", "open", string(max + 17, 0), key, iv);
    check("ETOOBIG", "seal", {}, key, iv, string(max + 1, 0));
    const string aad("a\0b", 3), full(max, '\xff'), nextIv(12, 2);
    check("", "seal", full, key, nextIv, aad);
    assert(out.size() == max + 16);
    const string large = out;
    check("", "open", large, key, nextIv, aad);
    assert(out == full);
    std::cout << "libcrypto vectors, binary limits and GCM failure isolation passed\n";
}
