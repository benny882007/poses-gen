#!/usr/bin/env python3
"""Простой HTTP-сервер для Pose Studio. Node.js не нужен."""
import http.server
import socketserver
import os
import webbrowser
from pathlib import Path

PORT = 8080
DIR = Path(__file__).parent.resolve()

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIR), **kwargs)

    def log_message(self, format, *args):
        print(f"[{self.log_date_time_string()}] {args[0]}")

os.chdir(DIR)
with socketserver.TCPServer(("", PORT), Handler) as httpd:
    url = f"http://127.0.0.1:{PORT}/"
    print(f"Pose Studio → {url}")
    print("Ctrl+C чтобы остановить")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nОстановлено")
