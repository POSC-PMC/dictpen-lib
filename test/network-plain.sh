#!/bin/sh
# Run with sh from the SDK checkout on Linux.
set -eu
out=build/net-ext/plain
git check-ignore -q "$out/loopback"
mkdir -p "$out"
export TMPDIR="$PWD/$out"
src=features/network/native
test -f "$src/plain.hpp" && test -f "$src/plain.cpp" || { echo 'PlainSocket implementation missing' >&2; exit 1; }
"${CXX:-g++}" -std=c++17 -Wall -Wextra -Werror -pthread -I"$src" test/network-plain.cpp "$src/plain.cpp" -o "$out/loopback"
timeout 15 "$out/loopback"
