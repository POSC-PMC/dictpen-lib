#include "transport.hpp"
#include <cassert>
#include <chrono>
#include <iostream>
#include <thread>
#ifdef __linux__
#include <filesystem>
#endif

using namespace dictpen::network;

static void expectError(const Request& req, const char* error) {
    const auto res = perform(req);
    if (res.error != error) std::cerr << "expected " << error << ", got " << res.error << '\n';
    assert(res.error == error && !res.status && res.body.empty() && res.headers.empty());
}

int main(int argc, char** argv) {
    assert(argc == 3);
    const std::string base = std::string("https://localhost:") + argv[1];
    Request req;
    req.caFile = argv[2];
    req.url = base + "/";
    req.maxBytes = 5;
    const auto first = perform(req);
    if (!first.error.empty()) std::cerr << first.error << '\n';
    assert(first.error.empty() && first.status == 200 && first.body == "hello");
    std::string values;
    for (const auto& item : first.headers) if (item.first == "X-Test") values += item.second;
    assert(values == "firstsecond");
    auto post = req;
    post.method = "POST";
    post.headers.emplace_back("X-Test", "ok");
    post.body = std::string("A\0B", 3);
    const auto echoed = perform(post);
    assert(echoed.status == 201 && echoed.body == post.body);
    post.body.clear();
    assert(perform(post).status == 201);
    auto bad = req;
    bad.caFile.clear();
    expectError(bad, "ETLS");
    bad = req;
    bad.url = std::string("https://127.0.0.1:") + argv[1] + '/';
    expectError(bad, "ETLS");
    for (auto url : {"http://localhost", "file:///tmp/test", "https://", "https://user@localhost", "https://localhost/\r\nX: bad"}) {
        bad.url = url;
        expectError(bad, "EINVAL");
    }
    bad = req;
    bad.url.push_back('\0');
    expectError(bad, "EINVAL");
    for (auto name : {"Host", "Content-Length", "trAnsfer-encoding", "X:Bad", "Bad Header"}) {
        bad = req;
        bad.headers.emplace_back(name, "bad");
        expectError(bad, "EINVAL");
    }
    bad = req;
    bad.headers.emplace_back("X-Test", "x\r\nInjected: yes");
    expectError(bad, "EINVAL");
    bad = req;
    bad.method = "PUT";
    expectError(bad, "EINVAL");
    bad = req;
    bad.timeoutMs = 0;
    expectError(bad, "EINVAL");
    bad = req;
    bad.maxBytes = 0;
    expectError(bad, "EINVAL");
    bad = req;
    bad.maxBytes = 4;
    expectError(bad, "ETOOBIG");
    req.url = base + "/chunks";
    expectError(req, "ETOOBIG");
    req.url = base + "/big-header";
    expectError(req, "ETOOBIG");
    req.url = base + "/missing";
    assert(perform(req).status == 404);
    req.url = base + "/redirect";
    assert(perform(req).status == 302);
    req.url = base + "/slow";
    req.timeoutMs = 500;
    const auto start = std::chrono::steady_clock::now();
    expectError(req, "ETIMEDOUT");
    assert(std::chrono::steady_clock::now() - start < std::chrono::seconds(1));
    std::atomic_bool canceled{true};
    req.cancel = &canceled;
    req.timeoutMs = 4000;
    expectError(req, "ECANCELED");
    canceled = false;
    std::thread canceler([&] { std::this_thread::sleep_for(std::chrono::milliseconds(80)); canceled = true; });
    expectError(req, "ECANCELED");
    canceler.join();
#ifdef __linux__
    auto fds = [] { return std::distance(std::filesystem::directory_iterator("/proc/self/fd"), std::filesystem::directory_iterator()); };
    auto before = fds();
#endif
    for (int i = 0; i < 12; ++i) {
        assert(perform(post).status == 201);
        expectError(bad, "ETOOBIG");
    }
#ifdef __linux__
    assert(fds() == before);
#endif
    std::cout << "HTTPS transfer, verification, bounds and cleanup passed\n";
}
