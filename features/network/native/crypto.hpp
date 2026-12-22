#pragma once

#include <cstddef>
#include <string>

namespace dictpen::network {
// Binary strings. seal appends the 16-byte tag; never reuse an IV with a key.
// Empty return means success. On failure output is empty, including auth failures.
std::string crypto(const std::string& op, const std::string& data, const std::string& key,
                   const std::string& iv, const std::string& aad, std::size_t count,
                   std::string& output);
}
