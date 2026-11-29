"""Rebuild the app-local X7P ELF; no target libraries or device connection required.

From the project root, with Zig installed on PATH or as a local ziglang package:
  python -I native/build.py --sdk G:/youdao/sdk/iot_miniapp_sdk-master
  node --test tests/native.test.cjs
Run the callback test with the local host C compiler (example for Git Bash):
  clang -std=c11 -isystem G:/youdao/sdk/iot_miniapp_sdk-master/include native/challenge.c native/tests/challenge_host.c -o /tmp/pensdk-test.exe
  /tmp/pensdk-test.exe
Use --out to build into another directory for byte-for-byte comparison.
Keep prebuilds/x7p/NOTICE.txt with distributed copies of the library.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

NATIVE = Path(__file__).resolve().parent
FILE = 'libjsapi_pensdk.so'
ABI = 'aarch64-linux-gnu'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def zig_path():
    zig = shutil.which('zig')
    if zig:
        return zig
    package = importlib.util.find_spec('ziglang')
    if package and package.origin:
        bundled = Path(package.origin).parent / ('zig.exe' if os.name == 'nt' else 'zig')
        if bundled.is_file():
            return str(bundled)
    raise SystemExit('An existing Zig installation is required; use --zig PATH.')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--sdk', type=Path, required=True, help='local iot_miniapp_sdk root (headers only)')
    parser.add_argument('--zig', help='path to an existing Zig executable')
    parser.add_argument('--out', type=Path, default=NATIVE.parent / 'prebuilds' / 'x7p')
    args = parser.parse_args()
    zig = args.zig or zig_path()
    include = args.sdk.resolve() / 'include'
    header_hashes = {h: sha((include / h).read_bytes()) for h in ('quickjs/quickjs.h', 'jsmodules/JSCModuleExtension.h')}
    version = subprocess.check_output([zig, 'version'], text=True).strip()
    with tempfile.TemporaryDirectory(prefix='pensdk-native-') as tmp:
        work = Path(tmp)
        # Keep compiler caches out of the caller's workspace and global profile.
        env = dict(os.environ, ZIG_LOCAL_CACHE_DIR=str(work / 'local-cache'),
                   ZIG_GLOBAL_CACHE_DIR=str(work / 'global-cache'), SOURCE_DATE_EPOCH='0')
        binary = work / FILE
        # Use the target's libc headers while compiling; link no CRT, libc or SDK .a/.so.
        objects = []
        for name in ('challenge', 'module'):
            obj = work / (name + '.o')
            subprocess.run([zig, 'cc', '-target', ABI, '-std=c11', '-O2', '-g0',
                            '-fPIC', '-fvisibility=hidden', '-fno-stack-protector', '-fno-sanitize=all',
                            '-isystem', str(include), '-c', str(NATIVE / (name + '.c')), '-o', str(obj)],
                           cwd=work, env=env, check=True)
            objects.append(str(obj))
        subprocess.run([zig, 'cc', '-target', ABI, '-nostdlib', '-shared', '-s',
                        '-Wl,-soname,' + FILE, '-Wl,-z,now,-z,relro,-z,noexecstack', *objects,
                        '-o', str(binary)], cwd=work, env=env, check=True)
        data = binary.read_bytes()
    if data[:8] != b'\x7fELF\x02\x01\x01\x00' or struct.unpack_from('<HH', data, 16) != (3, 183):
        raise SystemExit('Compiler did not produce the expected little-endian ELF64/AArch64 ET_DYN.')
    manifest = {'schemaVersion': 1, 'platform': 'x7p', 'module': 'pensdk_native',
                'file': FILE, 'sha256': sha(data), 'size': len(data), 'abi': ABI,
                'elf': {'class': 'ELF64', 'endianness': 'little', 'machine': 'AArch64',
                        'type': 'ET_DYN', 'osAbi': 'System V'},
                'entrypoint': 'custom_init_jsapis', 'exports': ['default', 'challenge'],
                'build': {'compiler': 'Zig ' + version, 'headerSha256': header_hashes},
                'deviceVerified': False}
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / FILE).write_bytes(data)
    (args.out / 'manifest.json').write_bytes((json.dumps(manifest, indent=2) + '\n').encode('utf-8'))
    print(f'{manifest["sha256"]}  {args.out / FILE}')


if __name__ == '__main__':
    main()
