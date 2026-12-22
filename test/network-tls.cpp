#include "tls.hpp"
#include <cassert>
#include <chrono>
#include <thread>

using namespace std::chrono_literals;

int main(int argc, char** argv) {
    assert(argc == 3);
    const int port = std::stoi(argv[1]), stall = std::stoi(argv[2]);
    dictpen::network::TlsSocket socket;
    std::atomic_bool cancel{false};
    auto connect = [&](int p, int timeout = 2000) {
        return socket.connect("localhost", p, "cert.pem", timeout, &cancel);
    };
    std::string data = "old";
    assert(socket.read(4, data, 500, nullptr) == "ECLOSED" && data.empty());
    assert(socket.write("x", 500, nullptr) == "ECLOSED");
    for (auto host : {"", "user@localhost", "localhost/path", "localhost:1", "x?y", "a..b"})
        assert(socket.connect(host, port, "cert.pem", 100, nullptr) == "EINVAL");
    assert(connect(0) == "EINVAL" && connect(65536) == "EINVAL" && connect(port, 0) == "EINVAL");
    assert(socket.connect("127.0.0.1", port, "cert.pem", 2000, nullptr) == "ETLS");
    assert(socket.connect("localhost", port, "", 2000, nullptr) == "ETLS");
    assert(connect(stall, 90) == "ETIMEDOUT");
    cancel = true;
    assert(connect(port) == "ECANCELED");
    cancel = false;
    assert(connect(port).empty());
    assert(socket.read(0, data, 100, nullptr) == "EINVAL");
    assert(socket.read(8, data, 100, nullptr) == "ETIMEDOUT" && data.empty());
    std::thread interrupt([&] { std::this_thread::sleep_for(40ms); cancel = true; });
    assert(socket.read(4, data, 2000, &cancel) == "ECANCELED" && data.empty());
    interrupt.join();
    assert(socket.write("x", 1000, &cancel) == "ECANCELED");
    cancel = false;
    std::string binary;
    for (int i = 0; i < 65536; ++i) binary.push_back(static_cast<char>(i));
    for (int cycle = 0; cycle < 2; ++cycle) {
        assert(connect(port).empty());
        assert(socket.write("E" + binary, 2000, &cancel).empty());
        std::string echo;
        do {
            assert(socket.read(997, data, 2000, &cancel).empty());
            assert(data.size() <= 997);
            echo += data;
            assert(echo.size() <= binary.size());
        } while (!data.empty());
        assert(echo == binary);
        socket.close();
        socket.close();
    }
}
