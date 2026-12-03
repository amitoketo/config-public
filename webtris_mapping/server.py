"""Entry point: serve the local WebTRIS map on http://127.0.0.1:8790/.

    make serve   (or)   uv run python server.py

Orchestration only. Settings, the upstream client and the request handler live
in their own modules.
"""

from __future__ import annotations

from http.server import ThreadingHTTPServer
from pathlib import Path

from dotenv import load_dotenv

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE

# Load .env first so the settings module sees any overrides.
load_dotenv(REPO_ROOT / ".env")

import handler as handler_mod  # noqa: E402  (after .env, so settings see it)
import settings as settings_mod  # noqa: E402
import upstream as upstream_mod  # noqa: E402


def main() -> None:
    settings = settings_mod.load()
    upstream = upstream_mod.Upstream(
        base_url=settings.upstream_base,
        cache_dir=settings.cache_dir,
        layer_ttl_hours=settings.layer_ttl_hours,
        quality_ttl_hours=settings.quality_ttl_hours,
        timeout_seconds=settings.timeout_seconds,
    )
    server = ThreadingHTTPServer((settings.host, settings.port), handler_mod.make_handler(settings, upstream))
    print(f"WebTRIS map on http://{settings.host}:{settings.port}/  (upstream {settings.upstream_base}); Ctrl+C stops", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
