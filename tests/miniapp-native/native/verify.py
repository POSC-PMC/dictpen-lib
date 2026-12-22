"""Offline Windows penws tests and AArch64 cross-build; no downloads/devices.
Run: python -I tests/miniapp-native/native/verify.py --ucrt UCRT64_ROOT
The optional cross-check needs ziglang, target OpenSSL inputs and QuickJS headers.
"""
import argparse
import hashlib
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
OWNED = ROOT / 'features/miniapp-native'
parser = argparse.ArgumentParser()
parser.add_argument('--ucrt', type=Path, required=True)
parser.add_argument('--openssl-include', type=Path)
parser.add_argument('--openssl-lib', type=Path)
parser.add_argument('--quickjs-include', type=Path, default=ROOT / 'third_party/iot_miniapp_sdk/include/quickjs')
args = parser.parse_args()
if bool(args.openssl_include) != bool(args.openssl_lib):
    parser.error('provide both target OpenSSL paths or neither')
args.out = ROOT / 'build/native-port/host'
args.out.mkdir(parents=True, exist_ok=True)

def run(command, timeout=180):
    command = [str(value) for value in command]
    print(subprocess.list2cmdline(command), flush=True)
    subprocess.run(command, check=True, timeout=timeout)

write_exe = args.out / 'penws-write-test.exe'
run([args.ucrt / 'bin/clang.exe', '-std=gnu11', '-O1', '-Wall', '-Wextra', '-Werror',
     Path(__file__).parent / 'write_test.c', '-o', write_exe, args.ucrt / 'lib/libcrypto.a',
     '-lws2_32', '-lcrypt32', '-lbcrypt'])
with tempfile.TemporaryDirectory(dir=args.out) as directory:
    subprocess.run([write_exe], cwd=directory, timeout=20, check=True)
    assert sorted(item.name for item in (Path(directory) / 'files').iterdir()) == ['child', 'out', 'out.tmp']

exe = args.out / 'penws-test.exe'
run([args.ucrt / 'bin/clang.exe', '-std=gnu11', '-g', '-O1', '-Wall', '-Wextra', '-Werror',
     '-Wno-unused-function', '-I', Path(__file__).parent, Path(__file__).parent / 'penws_test.c',
     '-o', exe, args.ucrt / 'lib/libwinpthread.a', args.ucrt / 'lib/libcrypto.a',
     '-lws2_32', '-lcrypt32', '-lbcrypt'])
run([exe], timeout=20)
if not args.openssl_include:
    print('Host suite only; no cross-compilation requested.')
    sys.exit(0)
so = args.out / 'libjsapi_penws.so'
run([sys.executable, '-I', '-m', 'ziglang', 'cc', '-target', 'aarch64-linux-gnu.2.26',
     '-std=gnu11', '-fPIC', '-shared', '-O2', '-Wall', '-Wextra', '-Werror',
     '-Wno-unused-parameter', '-Wno-cast-function-type-mismatch', '-I', args.quickjs_include,
     '-I', args.openssl_include, OWNED / 'native/ws/penws.c',
     args.openssl_lib / 'libssl.so.1.1', args.openssl_lib / 'libcrypto.so.1.1',
     '-lpthread', '-Wl,-soname,libjsapi_penws.so', '-o', so])

data = so.read_bytes()
assert data[:6] == b'\x7fELF\x02\x01', 'not little-endian ELF64'
assert struct.unpack_from('<H', data, 18)[0] == 183, 'not AArch64'
shoff = struct.unpack_from('<Q', data, 40)[0]
shsize, shnum = struct.unpack_from('<HH', data, 58)
sections = [struct.unpack_from('<IIQQQQIIQQ', data, shoff + i * shsize) for i in range(shnum)]
needed, exports = [], []
for sec in sections:
    if sec[1] not in (6, 11):
        continue
    strings_sec = sections[sec[6]]
    strings = data[strings_sec[4]:strings_sec[4] + strings_sec[5]]
    def text(offset):
        return strings[offset:strings.index(b'\0', offset)].decode()
    if sec[1] == 6:
        for off in range(sec[4], sec[4] + sec[5], sec[9]):
            tag, value = struct.unpack_from('<qQ', data, off)
            if tag == 1:
                needed.append(text(value))
    else:
        for off in range(sec[4], sec[4] + sec[5], sec[9]):
            name, info, other, index, value, size = struct.unpack_from('<IBBHQQ', data, off)
            if index and info >> 4 == 1:
                exports.append(text(name))
assert 'custom_init_jsapis' in exports
assert 'libssl.so.1.1' in needed and 'libcrypto.so.1.1' in needed
print('PASS ELF64 AArch64; exported custom_init_jsapis; NEEDED=' + ', '.join(needed))
for file in (OWNED / 'native/ws/penws.c', exe, so):
    payload = file.read_bytes()
    print(f'{file}: {len(payload)} bytes sha256={hashlib.sha256(payload).hexdigest()}')
