#!/usr/bin/env python3
"""Простой локальный HTTP-сервер для Pose Studio. Node.js не нужен."""
import http.server
import os
import socketserver
from pathlib import Path

HOST = os.environ.get("POSE_STUDIO_HOST", "127.0.0.1")
PORT = int(os.environ.get("POSE_STUDIO_PORT", "8080"))
DIR = Path(__file__).parent.resolve()


# Serve only the browser editor and its runtime modules. In particular, do not
# expose repository metadata, development files, tests, or local configuration.
ALLOWED_FILES = {
    "index.html",
    "model-data.js",
    "model-lib.js",
    "anatomy-model.js",
    "anatomy-solver.js",
    "legacy-anatomy-converter.js",
    "legacy-anatomy-drag-adapter.js",
    "anatomy-operations.js",
    "anatomy-workspace.js",
    "project-storage.js",
    "anatomy-document.js",
    "history.js",
    "body-shape-profile.js",
    "body-surface-geometry.js",
    "body-torso-geometry.js",
    "body-surface-renderer.js",
    "ui.js",
}
class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIR), **kwargs)

    def send_head(self):
        # Validate the resolved target before SimpleHTTPRequestHandler can
        # serve it, including symlinks and traversal attempts.
        translated = Path(super().translate_path(self.path)).resolve()
        try:
            relative = translated.relative_to(DIR)
        except ValueError:
            self.send_error(404, "File not found")
            return None

        if relative != Path(".") and relative.as_posix() not in ALLOWED_FILES:
            self.send_error(404, "File not found")
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(403, "Directory listing is disabled")
        return None

    def log_message(self, format, *args):
        print(f"[{self.log_date_time_string()}] {args[0]}")


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def make_server(host=HOST, port=PORT):
    """Create the static-file server; callers own its lifecycle."""
    return ReusableTCPServer((host, port), Handler)


def main():
    with make_server() as httpd:
        host, port = httpd.server_address[:2]
        display_host = "127.0.0.1" if host == "0.0.0.0" else host
        print(f"Pose Studio → http://{display_host}:{port}/")
        if host == "0.0.0.0":
            print("Внимание: сервер доступен на всех сетевых интерфейсах.")
        print("Ctrl+C чтобы остановить")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nОстановлено")


if __name__ == "__main__":
    main()
