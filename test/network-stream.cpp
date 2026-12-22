#include "transport.hpp"
#include "tls.hpp"
#include <cassert>
#include <fstream>
#include <iostream>
#include <iterator>
#include <stdexcept>

using namespace dictpen::network;

static std::string load(const char* file) {
    std::ifstream input(file);
    assert(input);
    return {std::istreambuf_iterator<char>(input), {}};
}

int main(int argc, char** argv) {
    assert(argc == 2);
    const auto port = std::stoi(argv[1]);
    const auto base = std::string("https://localhost:") + argv[1];
    Request r;
    r.caFile = "server.pem";
    r.url = base + "/";
    r.timeoutMs = 6000;
    assert(perform(r).error == "ETLS");
    r.clientCert = load("client.pem");
    assert(perform(r).error == "EINVAL");
    r.clientKey = load("server.key");
    const auto mismatch = perform(r);
    if (mismatch.error != "ETLS") std::cerr << "mismatched key: " << mismatch.error << '\n';
    assert(mismatch.error == "ETLS");
    r.clientKey = load("client.key");
    auto response = perform(r);
    assert(response.error.empty() && response.status == 200 && response.body == "ok");
    r.url = std::string("https://127.0.0.1:") + argv[1];
    assert(perform(r).error == "ETLS");

    TlsSocket socket;
    auto connect = [&](const std::string& cert, const std::string& key) {
        return socket.connect("localhost", port, r.caFile, 5000, nullptr, cert, key);
    };
    assert(connect({}, {}) == "ETLS");
    assert(connect({}, r.clientKey) == "EINVAL");
    assert(connect(r.clientCert, load("server.key")) == "ETLS");
    assert(connect("client.pem", "client.key") == "EINVAL");
    assert(connect(std::string(65537, 'a'), r.clientKey) == "EINVAL");
    assert(connect(r.clientCert, r.clientKey + '\0') == "EINVAL");
    assert(connect(r.clientCert, r.clientKey).empty());
    assert(socket.write("GET / HTTP/1.0\r\nHost: localhost\r\n\r\n", 3000, nullptr).empty());
    std::string prefix, bytes;
    while (prefix.size() < 12) {
        assert(socket.read(12 - prefix.size(), bytes, 3000, nullptr).empty() && !bytes.empty());
        prefix += bytes;
    }
    assert(prefix == "HTTP/1.0 200");
    socket.close();

    r.url = base + "/early";
    r.maxBytes = 6;
    std::string chunks;
    r.onChunk = [&](const char* p, std::size_t n) {
        chunks.append(p, n);
        if (chunks.size() == 3) std::ofstream("first.seen").put('1');
        return true;
    };
    response = perform(r);
    assert(response.error.empty() && response.status == 200 && !response.headers.empty());
    assert(response.body.empty() && chunks == std::string("a\0bcde", 6));
    chunks.clear();
    r.url = base + "/limit";
    r.maxBytes = 5;
    response = perform(r);
    assert(response.error == "ETOOBIG" && response.body.empty() && chunks.size() <= 5);
    r.onChunk = [](const char*, std::size_t) { return false; };
    r.url = base + "/";
    assert(perform(r).error == "ECANCELED");
    r.onChunk = [](const char*, std::size_t) -> bool { throw std::runtime_error("stop"); };
    assert(perform(r).error == "EIO");
}
