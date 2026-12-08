import http.client
import threading
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import server


class ServerTests(unittest.TestCase):
    def test_default_bind_is_loopback(self):
        self.assertEqual(server.HOST, "127.0.0.1")

    def test_serves_application_from_project_directory(self):
        httpd = server.make_server(port=0)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        try:
            self.assertEqual(httpd.server_address[0], "127.0.0.1")
            thread.start()
            with urlopen(f"http://127.0.0.1:{httpd.server_address[1]}/", timeout=3) as response:
                self.assertEqual(response.status, 200)
                body = response.read().decode("utf-8")
                self.assertIn("Pose Studio", body)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)

    def test_serves_all_application_assets(self):
        httpd = server.make_server(port=0)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        try:
            thread.start()
            for path in ("/index.html", "/model-data.js", "/model-lib.js", "/ui.js"):
                with self.subTest(path=path):
                    with urlopen(
                        f"http://127.0.0.1:{httpd.server_address[1]}{path}",
                        timeout=3,
                    ) as response:
                        self.assertEqual(response.status, 200)
                        self.assertGreater(int(response.headers["Content-Length"]), 0)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)

    def test_does_not_serve_repository_or_development_files(self):
        httpd = server.make_server(port=0)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        blocked_paths = (
            "/server.py",
            "/README.md",
            "/package.json",
            "/tests/test_server.py",
            "/.git/config",
            "/.grok/app-env.json",
            "/../server.py",
            "/public/",
        )
        try:
            thread.start()
            for path in blocked_paths:
                with self.subTest(path=path):
                    with self.assertRaises(HTTPError) as error:
                        urlopen(
                            f"http://127.0.0.1:{httpd.server_address[1]}{path}",
                            timeout=3,
                        )
                    self.assertEqual(error.exception.code, 404)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)


    def test_encoded_traversal_paths_cannot_reach_repository_files(self):
        httpd = server.make_server(port=0)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        paths = (
            "/%2e%2e/server.py",
            "/..%2fserver.py",
            "/%2e%2e%2fserver.py",
            "/%252e%252e%252fserver.py",
        )
        try:
            thread.start()
            for path in paths:
                with self.subTest(path=path):
                    connection = http.client.HTTPConnection(
                        "127.0.0.1", httpd.server_address[1], timeout=3
                    )
                    try:
                        connection.request("GET", path)
                        response = connection.getresponse()
                        self.assertEqual(response.status, 404)
                        response.read()
                    finally:
                        connection.close()
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)

    def test_does_not_serve_directory_paths(self):
        httpd = server.make_server(port=0)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        try:
            thread.start()
            with self.assertRaises(HTTPError) as error:
                urlopen(f"http://127.0.0.1:{httpd.server_address[1]}/tests/", timeout=3)
            self.assertEqual(error.exception.code, 404)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)


    def test_blocked_paths_return_404_even_if_legacy_sentinel_exists(self):
        sentinel = server.NOT_FOUND
        previous = sentinel.read_bytes() if sentinel.exists() else None
        sentinel.write_text("must never be served", encoding="utf-8")
        httpd = server.make_server(port=0)
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        try:
            thread.start()
            base = f"http://127.0.0.1:{httpd.server_address[1]}"
            for request in (
                Request(f"{base}/README.md"),
                Request(f"{base}/README.md", method="HEAD"),
            ):
                with self.subTest(method=request.get_method()):
                    with self.assertRaises(HTTPError) as error:
                        urlopen(request, timeout=3)
                    self.assertEqual(error.exception.code, 404)
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=3)
            if previous is None:
                sentinel.unlink(missing_ok=True)
            else:
                sentinel.write_bytes(previous)



    def test_symlinked_application_asset_cannot_escape_project_directory(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            project = base / "project"
            project.mkdir()
            outside = base / "outside.html"
            outside.write_text("outside secret", encoding="utf-8")
            (project / "index.html").symlink_to(outside)

            with patch("server.DIR", project):
                httpd = server.make_server(port=0)
                thread = threading.Thread(target=httpd.serve_forever, daemon=True)
                try:
                    thread.start()
                    url = f"http://127.0.0.1:{httpd.server_address[1]}/index.html"
                    for request in (Request(url), Request(url, method="HEAD")):
                        with self.subTest(method=request.get_method()):
                            with self.assertRaises(HTTPError) as error:
                                urlopen(request, timeout=3)
                            self.assertEqual(error.exception.code, 404)
                finally:
                    httpd.shutdown()
                    httpd.server_close()
                    thread.join(timeout=3)



if __name__ == "__main__":
    unittest.main()
