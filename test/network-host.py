"""Offline: python -B test/network-host.py (C++17, libcurl/OpenSSL, openssl CLI)."""
import os
import ssl
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NATIVE = ROOT / 'features/network/native'


class Handler(BaseHTTPRequestHandler):
    def handle(self):
        try:
            super().handle()
        except (ConnectionResetError, BrokenPipeError):
            # Verification failures and early transfer aborts close the client socket.
            pass

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/slow':
            self.server.stop_event.wait(2)
            return
        if self.path == '/big-header':
            self.send_response(200)
            self.send_header('X-Filler', 'a' * 40000)
            self.end_headers()
            return
        if self.path == '/chunks':
            self.send_response(200)
            self.send_header('Transfer-Encoding', 'chunked')
            self.end_headers()
            self.wfile.write(b'3\r\nabc\r\n3\r\ndef\r\n0\r\n\r\n')
            return
        self.send_response(302 if self.path == '/redirect' else 404 if self.path == '/missing' else 200)
        if self.path == '/redirect':
            self.send_header('Location', '/')
        self.send_header('X-Test', 'first')
        self.send_header('X-Test', 'second')
        self.send_header('Content-Length', '5')
        self.end_headers()
        self.wfile.write(b'hello')

    def do_POST(self):
        data = self.rfile.read(int(self.headers['Content-Length']))
        self.send_response(201 if self.headers['X-Test'] == 'ok' else 400)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class NetworkHost(unittest.TestCase):
    def test_real_transport(self):
        self.assertTrue((NATIVE / 'transport.cpp').is_file(), 'native HTTPS implementation missing')
        output = ROOT / 'build/network-host'
        subprocess.run(['git', 'check-ignore', '-q', 'build/network-host/probe'], cwd=ROOT, check=True)
        output.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output) as tmp:
            exe = Path(tmp) / ('probe.exe' if os.name == 'nt' else 'probe')
            subprocess.run([os.getenv('CXX', 'g++'), '-std=c++17', '-Wall', '-Wextra', '-Werror',
                            '-I', NATIVE, ROOT / 'test/network-host.cpp', NATIVE / 'transport.cpp',
                            os.getenv('CURL_LIB', '-lcurl'), '-pthread', '-o', exe], cwd=tmp, check=True, timeout=300)
            pem, key = Path(tmp) / 'server.pem', Path(tmp) / 'server.key'
            subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                            '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
                            '-keyout', key, '-out', pem], cwd=tmp, stderr=subprocess.PIPE, check=True, timeout=30)
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ctx.load_cert_chain(pem, key)
            with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                server.socket = ctx.wrap_socket(server.socket, server_side=True)
                server.stop_event = threading.Event()
                thread = threading.Thread(target=server.serve_forever)
                thread.start()
                try:
                    subprocess.run([exe, str(server.server_port), pem], cwd=tmp, check=True, timeout=30)
                finally:
                    server.stop_event.set()
                    server.shutdown()
                    thread.join()


if __name__ == '__main__':
    unittest.main()
