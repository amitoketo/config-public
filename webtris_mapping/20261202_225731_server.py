"""Entry point: serve the local WebTRIS map on http://127.0.0.1:8790/.

    make webtris-map            (or)   uv run python 20261202_225731_server.py

Orchestration only. Settings, the upstream client and the request handler live
in their own modules, loaded by file path because the date-stamped file names
are not valid Python identifiers.
"""

from __future__ import annotations

import importlib.util
import sys
from http.server import ThreadingHTTPServer
from pathlib import Path

from dotenv import load_dotenv

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE
STAMP = "20261202_225731"

# Load .env first so the settings module sees any overrides.
load_dotenv(REPO_ROOT / ".env")


def _load(name: str):
    """Import a sibling module from its date-stamped file name."""
    spec = importlib.util.spec_from_file_location(f"webtris_map_{name}", HERE / f"{STAMP}_{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses look their module up here
    spec.loader.exec_module(module)
    return module


def main() -> None:
    settings_mod, upstream_mod, handler_mod = _load("settings"), _load("upstream"), _load("handler")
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
