#include "dictpen/version.hpp"
#include <cassert>
#include <cstring>

int main() {
    const char *value = dictpen_version();
    assert(value != nullptr);
    assert(std::strcmp(value, "0.1.0") == 0);
    return 0;
}
