#include "plain.hpp"
#include <arpa/inet.h>
#include <cassert>
#include <chrono>
#include <cstdio>
#include <filesystem>
#include <sys/socket.h>
#include <thread>
#include <unistd.h>

using dictpen::network::PlainSocket;
using namespace std::chrono_literals;

struct Peer {
    int fd;
    int port;
    Peer(int family, int type) : fd(socket(family, type, 0)) {
        assert(fd >= 0);
        sockaddr_in v4{};
        sockaddr_in6 v6{};
        v4.sin_family = AF_INET;
        v4.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        v6.sin6_family = AF_INET6;
        v6.sin6_addr = in6addr_loopback;
        auto* addr = family == AF_INET ? reinterpret_cast<sockaddr*>(&v4) : reinterpret_cast<sockaddr*>(&v6);
        socklen_t length = family == AF_INET ? sizeof(v4) : sizeof(v6);
        assert(bind(fd, addr, length) == 0);
        assert(getsockname(fd, addr, &length) == 0);
        port = ntohs(family == AF_INET ? v4.sin_port : v6.sin6_port);
    }
    ~Peer() { close(fd); }
};

static void roundtrip(int family, const char* host) {
    PlainSocket s;
    Peer tcp(family, SOCK_STREAM);
    assert(s.connect(host, tcp.port, false, 1000, nullptr) == "ECONNECT");
    assert(listen(tcp.fd, 1) == 0);
    assert(s.connect(host, tcp.port, false, 1000, nullptr).empty());
    int peer = accept(tcp.fd, nullptr, nullptr);
    assert(peer >= 0);
    std::string b = "old";
    assert(s.read(0, b, 5, nullptr) == "EINVAL" && b.empty());
    assert(s.read(4, b, 20, nullptr) == "ETIMEDOUT" && b.empty());
    std::atomic_bool cancel{false};
    std::thread interrupt([&] { std::this_thread::sleep_for(20ms); cancel = true; });
    assert(s.read(4, b, 1000, &cancel) == "ECANCELED" && b.empty());
    interrupt.join();
    const std::string payload("a\0b\xff", 4);
    assert(s.write(payload, 1000, nullptr).empty());
    char buf[32];
    assert(recv(peer, buf, 4, MSG_WAITALL) == 4 && std::string(buf, 4) == payload);
    assert(send(peer, buf, 4, 0) == 4);
    close(peer);
    std::string result;
    while (result.size() < 4) {
        assert(s.read(2, b, 1000, nullptr).empty() && !b.empty() && b.size() <= 2);
        result += b;
    }
    assert(result == payload);
    assert(s.read(1, b, 1000, nullptr).empty() && b.empty());
    assert(s.write(payload, 1000, nullptr) == "ECLOSED");
    s.close(); s.close();

    Peer udp(family, SOCK_DGRAM);
    assert(s.connect(host, udp.port, true, 1000, nullptr).empty());
    assert(s.write(std::string(65508, 'a'), 1000, nullptr) == "ETOOBIG");
    assert(s.write("", 1000, nullptr).empty());
    sockaddr_storage addr{};
    socklen_t n = sizeof(addr);
    auto* client = reinterpret_cast<sockaddr*>(&addr);
    assert(recvfrom(udp.fd, buf, sizeof(buf), 0, client, &n) == 0);
    assert(s.write(payload, 1000, nullptr).empty());
    assert(recv(udp.fd, buf, sizeof(buf), 0) == 4 && std::string(buf, 4) == payload);
    for (int size : {0, 4, 4}) assert(sendto(udp.fd, buf, size, 0, client, n) == size);
    assert(s.read(2, b, 1000, nullptr).empty() && b.empty());
    assert(s.read(3, b, 1000, nullptr) == "ETOOBIG" && b.empty());
    assert(s.read(4, b, 1000, nullptr).empty() && b == payload);
    assert(s.read(4, b, 1000, &cancel) == "ECANCELED" && b.empty());
    assert(s.write("", 1000, &cancel) == "ECANCELED");
}

static auto descriptors() {
    return std::distance(std::filesystem::directory_iterator("/proc/self/fd"), std::filesystem::directory_iterator{});
}

int main() {
    const auto baseline = descriptors();
    PlainSocket s;
    std::atomic_bool cancel{true};
    for (auto host : {"", "localhost", "127.1", "[::1]", "::1%lo", "127.0.0.1:80"})
        assert(s.connect(host, 80, false, 100, nullptr) == "EINVAL");
    assert(s.connect(std::string("::1\0x", 5), 80, true, 100, nullptr) == "EINVAL");
    assert(s.connect("::1", 0, true, 100, nullptr) == "EINVAL");
    assert(s.connect("::1", 65536, true, 100, nullptr) == "EINVAL");
    assert(s.connect("::1", 80, true, 120001, nullptr) == "EINVAL");
    assert(s.connect("::1", 80, true, 100, &cancel) == "ECANCELED");
    for (int i = 0; i < 2; ++i) {
        roundtrip(AF_INET, "127.0.0.1");
        roundtrip(AF_INET6, "::1");
        assert(descriptors() == baseline);
    }
    puts("PlainSocket: IPv4/IPv6 TCP and UDP loopback, bounds, cancellation, timeout, EOF, truncation and FD cleanup OK");
}
