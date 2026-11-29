"""Build the optional, app-local X7P power backend using local SDK headers only."""
import argparse
import json
import os
from pathlib import Path
import runpy
import struct
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
BASE = runpy.run_path(str(HERE.parent / 'build.py'))  # compiler discovery and hashing only
SHA, ABI = BASE['sha'], BASE['ABI']
DIST = HERE.parents[1] / 'prebuilds' / 'x7p' / 'power'
MODULE = 'pensdk_power'
FILE = 'libjsapi_pensdk_power.so'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sdk', type=Path, required=True, help='local iot_miniapp_sdk root (headers only)')
    parser.add_argument('--zig', help='existing Zig executable')
    parser.add_argument('--out', type=Path, default=DIST, help='dedicated power output directory')
    args = parser.parse_args()
    out = args.out.resolve()
    manifest = out / 'manifest.json'
    if (out == DIST.parent or (out / BASE['FILE']).exists() or
            (manifest.exists() and json.loads(manifest.read_bytes()).get('module') != MODULE)):
        parser.error('Use a separate directory; refusing to overwrite another module.')
    notice = (DIST / 'NOTICE.txt').read_bytes()
    zig = args.zig or BASE['zig_path']()
    include = args.sdk.resolve() / 'include'
    headers = {h: SHA((include / h).read_bytes()) for h in ('quickjs/quickjs.h', 'jsmodules/JSCModuleExtension.h')}
    version = subprocess.check_output([zig, 'version'], text=True).strip()
    with tempfile.TemporaryDirectory(prefix='pensdk-power-') as tmp:
        work = Path(tmp)
        env = dict(os.environ, ZIG_LOCAL_CACHE_DIR=str(work / 'local-cache'),
                   ZIG_GLOBAL_CACHE_DIR=str(work / 'global-cache'), SOURCE_DATE_EPOCH='0')
        cc = [zig, 'cc', '-target', ABI]
        objects = []
        for name in ('reader', 'module'):
            obj = work / (name + '.o')
            subprocess.run([*cc, '-std=c11', '-O2', '-g0', '-fPIC', '-fvisibility=hidden',
                            '-fno-stack-protector', '-fno-sanitize=all', '-Wall', '-Wextra', '-Werror',
                            '-isystem', str(include), '-c', str(HERE / (name + '.c')), '-o', str(obj)],
                           cwd=work, env=env, check=True)
            objects.append(str(obj))
        subprocess.run([*cc, '-nostdlib', '-shared', '-s', '-Wl,-soname,' + FILE,
                        '-Wl,-z,now,-z,relro,-z,noexecstack', *objects, '-o', str(work / FILE)],
                       cwd=work, env=env, check=True)
        data = (work / FILE).read_bytes()
    if data[:8] != b'\x7fELF\x02\x01\x01\x00' or struct.unpack_from('<HH', data, 16) != (3, 183):
        raise SystemExit('Expected little-endian ELF64/AArch64 ET_DYN.')
    result = {'schemaVersion': 1, 'platform': 'x7p', 'module': MODULE, 'file': FILE,
              'sha256': SHA(data), 'size': len(data), 'abi': ABI,
              'elf': {'class': 'ELF64', 'endianness': 'little', 'machine': 'AArch64',
                      'type': 'ET_DYN', 'osAbi': 'System V'},
              'entrypoint': 'custom_init_jsapis', 'exports': ['default', 'readPercent'],
              'build': {'compiler': 'Zig ' + version, 'headerSha256': headers}, 'deviceVerified': False}
    out.mkdir(parents=True, exist_ok=True)
    (out / FILE).write_bytes(data)
    if out != DIST:
        (out / 'NOTICE.txt').write_bytes(notice)
    manifest.write_bytes((json.dumps(result, indent=2) + '\n').encode('utf-8'))
    print(f'{result["sha256"]}  {out / FILE}')


if __name__ == '__main__':
    main()
