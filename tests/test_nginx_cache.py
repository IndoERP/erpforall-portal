"""Exercise the shipped Nginx snippets using two static releases and a local stub ERP."""
import gzip
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
from threading import Thread
import unittest

NGINX = Path(__file__).resolve().parents[1] / "deploy/nginx"


class Gateway(BaseHTTPRequestHandler):
    def do_POST(self):
        self.reply()

    def do_GET(self):
        self.reply()

    def reply(self):
        if self.path not in ("/erp/json/2/helpdesk.ticket/portal_index", "/portal/api/v1/careers/jobs"):
            self.send_error(404)
            return
        data = self.headers.get("Cookie", "public").encode()
        self.send_response(200)
        # Exercise the final Nginx policy even if another upstream enables caching.
        self.send_header("Cache-Control", "public, max-age=300")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


class CacheContract(unittest.TestCase):
    def test_export_and_gateways(self):
        backend = ThreadingHTTPServer(("127.0.0.1", 0), Gateway)
        Thread(target=backend.serve_forever, daemon=True).start()
        self.addCleanup(backend.server_close)
        self.addCleanup(backend.shutdown)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            published = root / "current/portal"
            published.mkdir(parents=True)
            index = published / "index.html"
            index.write_text("first page")
            (published / "404.html").write_text("missing page")
            static = root / "shared/portal/_next/static"
            static.mkdir(parents=True)
            script = b"/* Public portal bundle */\n" * 300
            (static / "build.js").write_bytes(script)
            image = b"fixture" * 400
            (static / "hero.avif").write_bytes(image)
            scripts = root / "shared/portal/assets"
            scripts.mkdir()
            for name in ("tickets-ABCDEFG2.js", "tickets-BCDEFG23.js", "tickets.js"):
                (scripts / name).write_text(name)
            with socket.socket() as address:
                address.bind(("127.0.0.1", 0))
                port = address.getsockname()[1]
            host = f"127.0.0.1:{backend.server_port}"
            for source in NGINX.glob("*.conf"):
                data = source.read_text().replace("/srv/erpforall-portal", str(root))
                data = data.replace("/etc/nginx/erpforall-portal", str(root)).replace("127.0.0.1:8765", host)
                (root / source.name).write_text(data)
            conf = root / "nginx.conf"
            conf.write_text(f"""
                pid {root}/nginx.pid;
                error_log {root}/error.log;
                events {{}}
                http {{
                    access_log off;
                    types {{ text/html html; application/javascript js; image/avif avif; }}
                    client_body_temp_path {root}/client;
                    proxy_temp_path {root}/proxy;
                    include {root}/routes.conf;
                    include {root}/careers-http.conf;
                    server {{
                        listen 127.0.0.1:{port};
                        server_name portal.example;
                        include {root}/static.conf;
                        include {root}/api.conf;
                        include {root}/careers.conf;
                        location /erp/json/2/ {{
                            include {root}/rpc-cache.conf;
                            proxy_pass http://{host};
                        }}
                    }}
                }}
            """)
            # The fixture owns its Nginx process, prefix, and unprivileged loopback port.
            nginx = [shutil.which("nginx") or "nginx", "-p", str(root), "-c", str(conf)]
            subprocess.run(nginx + ["-t"], check=True, capture_output=True)
            # One process uses the caller identity, including when invoked from a root-based CI.
            command = nginx + ["-g", "master_process off;"]
            subprocess.run(command, check=True, capture_output=True)

            def request(path, *, method="GET", headers=None):
                client = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
                try:
                    client.request(method, path, headers={"Host": "portal.example", **(headers or {})})
                    response = client.getresponse()
                    return response.status, response.headers, response.read()
                finally:
                    client.close()

            try:
                status, headers, body = request("/portal/")
                self.assertEqual((status, headers["Cache-Control"], body), (200, "no-cache", b"first page"))
                for conditional in ({"If-None-Match": headers["ETag"]}, {"If-Modified-Since": headers["Last-Modified"]}):
                    status, cached, body = request("/portal/", headers=conditional)
                    self.assertEqual((status, cached["Cache-Control"], body), (304, "no-cache", b""))
                previous = headers["ETag"]
                bundle = "/portal/_next/static/build.js"
                compressed = {"Accept-Encoding": "gzip", "Via": "1.1 edge.example"}
                status, headers, body = request(bundle, headers=compressed)
                self.assertEqual((status, headers["Content-Encoding"], gzip.decompress(body)), (200, "gzip", script))
                self.assertIn("accept-encoding", headers["Vary"].lower())
                self.assertLess(len(body), len(script))
                status, headers, body = request(bundle, headers={"Accept-Encoding": "identity"})
                self.assertEqual((status, headers["Content-Encoding"], body), (200, None, script))
                self.assertIn("accept-encoding", headers["Vary"].lower())
                status, headers, body = request("/portal/_next/static/hero.avif", headers=compressed)
                self.assertEqual((status, headers["Content-Encoding"], body), (200, None, image))
                modified = int(index.stat().st_mtime) - 2
                index.write_text("other page")
                os.utime(index, (modified, modified))
                self.assertEqual(request("/portal/", headers={"If-None-Match": previous})[2], b"other page")
                for path in ("_next/static/build.js", "assets/tickets-ABCDEFG2.js", "assets/tickets-BCDEFG23.js"):
                    status, headers, _ = request("/portal/" + path)
                    self.assertEqual((status, headers["Cache-Control"]), (200, "public, max-age=31536000, immutable"))
                self.assertEqual(request("/portal/assets/tickets.js")[1]["Cache-Control"], "no-cache")
                for missing in ("absent/", "_next/static/missing.js", "assets/tickets-ZZZZZZZZ.js"):
                    status, headers, _ = request("/portal/" + missing)
                    self.assertEqual((status, headers["Cache-Control"]), (404, "no-store"))
                for cookie in ("session_id=first", "session_id=second"):
                    status, headers, data = request("/portal/api/v1/tickets/list", method="POST", headers={
                        "Origin": "https://portal.example", "Content-Type": "application/json", "Cookie": cookie,
                    })
                    self.assertEqual((status, headers.get_all("Cache-Control"), data), (200, ["private, no-store"], cookie.encode()))
                status, headers, _ = request("/portal/api/v1/tickets/list")
                self.assertEqual((status, headers["Cache-Control"]), (405, "private, no-store"))
                status, headers, data = request("/portal/api/v1/careers/jobs", headers={"Cookie": "session_id=first"})
                self.assertEqual((status, headers.get_all("Cache-Control"), data), (200, ["no-store"], b"public"))
                status, headers, _ = request("/portal/api/v1/careers/jobs", headers={"X-ERP-Database": "different"})
                self.assertEqual((status, headers["Cache-Control"]), (400, "no-store"))
            finally:
                subprocess.run(nginx + ["-s", "quit"], check=True, capture_output=True)


if __name__ == "__main__":
    unittest.main()
