"""Linux: python3 -B test/network-tls.py (C++17, libcurl/OpenSSL, openssl)."""
import os
from pathlib import Path
import shlex
import socketserver
import ssl
import subprocess
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parents[1]
NATIVE = ROOT / 'features/network/native'


class Echo(socketserver.BaseRequestHandler):
    def handle(self):
        self.request.settimeout(4)
        try:
            with self.server.ctx.wrap_socket(self.request, server_side=True) as stream:
                if stream.recv(1) != b'E':
                    self.server.stop.wait(3)
                    return
                data = bytearray()
                while len(data) < 65536:
                    part = stream.recv(4096)
                    if not part:
                        return
                    data.extend(part)
                stream.sendall(data[:3])
                stream.sendall(data[3:])
                stream.unwrap().close()
        except OSError:
            # Rejected certificates and interrupted reads close before TLS shutdown.
            pass


class TLS(unittest.TestCase):
    def test_socket(self):
        for name in ('tls.hpp', 'tls.cpp'):
            self.assertTrue((NATIVE / name).is_file(), f'missing TLS implementation: {name}')
        out = ROOT / 'build/network-tls'
        subprocess.run(['git', 'check-ignore', '-q', 'build/network-tls/probe'], cwd=ROOT, check=True)
        out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=out) as tmp:
            env = dict(os.environ, TMPDIR=tmp)
            subprocess.run(['g++', '-std=c++17', '-Wall', '-Wextra', '-Werror', '-pthread',
                            '-I', NATIVE, *shlex.split(env.get('CURL_CFLAGS', '')),
                            ROOT / 'test/network-tls.cpp', NATIVE / 'tls.cpp', '-o', 'probe',
                            *shlex.split(env.get('CURL_LIBS', '-lcurl'))], cwd=tmp, env=env, check=True)
            subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                            '-keyout', 'key.pem', '-out', 'cert.pem', '-subj', '/CN=localhost',
                            '-addext', 'subjectAltName=DNS:localhost'], stderr=subprocess.PIPE,
                           cwd=tmp, env=env, check=True)
            addr = ('127.0.0.1', 0)
            with socketserver.ThreadingTCPServer(addr, Echo) as srv, socketserver.TCPServer(addr, Echo) as stall:
                srv.ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                srv.ctx.load_cert_chain(Path(tmp) / 'cert.pem', Path(tmp) / 'key.pem')
                srv.stop = threading.Event()
                thread = threading.Thread(target=srv.serve_forever)
                thread.start()
                try:
                    env.update(https_proxy='http://127.0.0.1:1', no_proxy='', NO_PROXY='')
                    subprocess.run(['./probe', str(srv.server_address[1]), str(stall.server_address[1])],
                                   cwd=tmp, env=env, check=True, timeout=16)
                finally:
                    srv.stop.set()
                    srv.shutdown()
                    thread.join()


if __name__ == '__main__':
    unittest.main()
