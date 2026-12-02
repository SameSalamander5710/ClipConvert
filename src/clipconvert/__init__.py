"""Local helper for ClipConvert: serve the site and run the JS tests."""
import argparse
import functools
import http.server
import shutil
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Fix MIME types: Windows can map .js to text/plain, and then ES modules fail.
TYPES = {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html"}


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}

    def end_headers(self):
        # No cache, so edits show up on reload.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def serve(port: int, open_browser: bool) -> int:
    handler = functools.partial(Handler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        url = f"http://localhost:{port}/"
        print(f"Serving {ROOT} at {url} (Ctrl+C to stop)")
        if open_browser:
            threading.Timer(0.4, webbrowser.open, args=(url,)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")
    return 0


def run_tests() -> int:
    node = shutil.which("node")
    if node is None:
        print("Node.js 20+ is needed to run the tests: https://nodejs.org/", file=sys.stderr)
        return 1
    files = sorted(str(p) for p in (ROOT / "tests").glob("*.test.mjs"))
    return subprocess.call([node, "--test", *files], cwd=ROOT)


def main() -> int:
    parser = argparse.ArgumentParser(prog="clipconvert", description=__doc__)
    sub = parser.add_subparsers(dest="cmd")
    p = sub.add_parser("serve", help="serve the site locally (default)")
    p.add_argument("-p", "--port", type=int, default=8000)
    p.add_argument("--no-browser", action="store_true", help="do not open a browser tab")
    sub.add_parser("test", help="run the JS tests with Node.js")
    args = parser.parse_args()
    if args.cmd == "test":
        return run_tests()
    return serve(getattr(args, "port", 8000), not getattr(args, "no_browser", False))


if __name__ == "__main__":
    sys.exit(main())
