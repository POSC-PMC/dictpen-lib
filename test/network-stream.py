"""Offline client-auth and incremental HTTP tests, Linux + OpenSSL + libcurl."""
import os
from pathlib import Path
import shlex
import ssl
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
NATIVE = ROOT / 'features/network/native'


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.send_response(200)
        if self.path == '/':
            self.send_header('Content-Length', '2')
            self.end_headers()
            self.wfile.write(b'ok')
            return
        self.send_header('Transfer-Encoding', 'chunked')
        self.end_headers()
        self.wfile.write(b'3\r\na\x00b\r\n')
        if self.path == '/early':
            # Only release the tail when the callback receives the first bytes.
            end = time.monotonic() + 4
            while not self.server.marker.exists():
                if time.monotonic() >= end:
                    return
                time.sleep(.01)
        self.wfile.write(b'3\r\ncde\r\n0\r\n\r\n')


class Stream(unittest.TestCase):
    def test_client_auth_and_streaming(self):
        self.assertIn('onChunk', (NATIVE / 'transport.hpp').read_text())
        out = ROOT / 'build/net-ext/stream'
        subprocess.run(['git', 'check-ignore', '-q', 'build/net-ext/stream/probe'], cwd=ROOT, check=True)
        out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=out) as tmp:
            env = dict(os.environ, TMPDIR=tmp)
            subprocess.run(['g++', '-std=c++17', '-Wall', '-Wextra', '-Werror', '-pthread',
                            '-I', NATIVE, *shlex.split(env.get('CURL_CFLAGS', '')),
                            ROOT / 'test/network-stream.cpp', NATIVE / 'transport.cpp', NATIVE / 'tls.cpp',
                            '-o', 'probe', *shlex.split(env.get('CURL_LIBS', '-lcurl'))],
                           cwd=tmp, env=env, check=True, timeout=300)
            for name in ('server', 'client'):
                subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                                '-keyout', name + '.key', '-out', name + '.pem', '-subj', '/CN=' + name,
                                '-addext', 'subjectAltName=DNS:localhost'], stderr=subprocess.PIPE,
                               cwd=tmp, env=env, check=True, timeout=30)
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            # TLS 1.3 can defer missing-client-cert alerts until the first read.
            ctx.maximum_version = ssl.TLSVersion.TLSv1_2
            ctx.load_cert_chain(Path(tmp) / 'server.pem', Path(tmp) / 'server.key')
            ctx.load_verify_locations(Path(tmp) / 'client.pem')
            ctx.verify_mode = ssl.CERT_REQUIRED
            with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as srv:
                srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
                srv.marker = Path(tmp) / 'first.seen'
                worker = threading.Thread(target=srv.serve_forever)
                worker.start()
                try:
                    subprocess.run(['./probe', str(srv.server_port)], cwd=tmp, env=env, check=True, timeout=30)
                finally:
                    srv.shutdown()
                    worker.join()


if __name__ == '__main__':
    unittest.main()
