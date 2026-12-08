import threading
import unittest
from urllib.request import urlopen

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


if __name__ == "__main__":
    unittest.main()
