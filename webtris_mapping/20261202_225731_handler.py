"""HTTP request handler: static files plus a small JSON API.

Routes
    GET /                               the map page
    GET /static/...                     files under ./static
    GET /api/config                     map engine, Leaflet basemaps, Google key + Map ID
    GET /api/layer/<id>                 WebTRIS sites for one layer
    GET /api/quality/monthly/<siteId>   monthly availability grid
    GET /api/quality/daily/<siteId>     daily availability by year
"""

from __future__ import annotations

import json
import re
from dataclasses import asdict
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler
from typing import Any, Callable

INDEX_FILE = "20261202_225731_index.html"

# Each API route is a regex over the path and a function of the matched integer.
_ROUTES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^/api/layer/(\d+)$"), "layer"),
    (re.compile(r"^/api/quality/monthly/(\d+)$"), "monthly_quality"),
    (re.compile(r"^/api/quality/daily/(\d+)$"), "daily_quality"),
]


def make_handler(settings: Any, upstream: Any) -> Callable[..., SimpleHTTPRequestHandler]:
    """Bind the settings and upstream client into a handler class for the server."""
    return partial(MapRequestHandler, settings=settings, upstream=upstream)


class MapRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, settings: Any, upstream: Any, **kwargs: Any) -> None:
        self.settings = settings
        self.upstream = upstream
        super().__init__(*args, directory=str(settings.static_dir), **kwargs)

    # -- routing ------------------------------------------------------------

    def do_GET(self) -> None:  # noqa: N802 (name fixed by http.server)
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            self.path = "/" + INDEX_FILE
            return super().do_GET()
        if path.startswith("/static/"):
            self.path = self.path[len("/static") :]
            return super().do_GET()
        if path == "/api/config":
            return self._send_json(
                {
                    "engine": self.settings.map_engine,
                    "basemaps": [asdict(b) for b in self.settings.basemaps],
                    "google": {"apiKey": self.settings.google_api_key, "mapId": self.settings.google_map_id},
                }
            )
        for pattern, method in _ROUTES:
            match = pattern.match(path)
            if match:
                return self._proxy(getattr(self.upstream, method), int(match.group(1)))
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_HEAD(self) -> None:  # noqa: N802
        self.send_error(HTTPStatus.METHOD_NOT_ALLOWED)

    # -- responses ----------------------------------------------------------

    def _proxy(self, fetch: Callable[[int], bytes], arg: int) -> None:
        """Relay one upstream call, mapping failures to sensible status codes."""
        try:
            body = fetch(arg)
        except ValueError as exc:
            return self._send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
        except Exception as exc:  # upstream down, timeout, and so on
            self.log_error("upstream failed: %s", exc)
            return self._send_json({"error": "WebTRIS could not be reached"}, HTTPStatus.BAD_GATEWAY)
        # WebTRIS labels its JSON text/html; the body is JSON, so say so.
        self._send_bytes(body, "application/json; charset=utf-8")

    def _send_json(self, payload: Any, status: HTTPStatus = HTTPStatus.OK) -> None:
        self._send_bytes(json.dumps(payload).encode(), "application/json; charset=utf-8", status)

    def _send_bytes(self, body: bytes, content_type: str, status: HTTPStatus = HTTPStatus.OK) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self) -> None:
        # Stop the browser caching our own JS/CSS while it is being edited.
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()
