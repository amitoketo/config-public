"""Settings for the local WebTRIS map, read from the environment.

Every value can be overridden in the project ``.env`` (see ``.env.example``).
The entry point loads ``.env`` before importing this module, so the defaults
below only apply when a variable is absent.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE


def _env(name: str, default: str) -> str:
    """Return an environment variable, falling back to ``default`` when unset or blank."""
    value = os.environ.get(name, "").strip()
    return value or default


def _path(name: str, default: Path) -> Path:
    """A path from the environment; relative paths are taken from the project root."""
    value = Path(_env(name, str(default)))
    return value if value.is_absolute() else REPO_ROOT / value


@dataclass(frozen=True)
class Basemap:
    """One background tile layer offered in the map's layer switcher."""

    name: str
    url: str
    attribution: str
    max_native_zoom: int = 19  # deepest zoom the provider serves; Leaflet scales tiles up beyond it
    labels_url: str = ""  # optional transparent labels layer drawn over the base


@dataclass(frozen=True)
class Settings:
    # Live WebTRIS web application the proxy reads from (not the /api/v1.0 API).
    upstream_base: str = field(
        default_factory=lambda: _env("WEBTRIS_SITE_BASE", "https://webtris.nationalhighways.co.uk").rstrip("/")
    )
    host: str = field(default_factory=lambda: _env("WEBTRIS_MAP_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(_env("WEBTRIS_MAP_PORT", "8790")))
    # Upstream responses are cached on disk; the site layers are ~2.8 MB in total.
    cache_dir: Path = field(default_factory=lambda: _path("WEBTRIS_MAP_CACHE_DIR", HERE / "cache"))
    layer_ttl_hours: float = field(default_factory=lambda: float(_env("WEBTRIS_MAP_LAYER_TTL_HOURS", "24")))
    quality_ttl_hours: float = field(default_factory=lambda: float(_env("WEBTRIS_MAP_QUALITY_TTL_HOURS", "6")))
    timeout_seconds: float = field(default_factory=lambda: float(_env("WEBTRIS_MAP_TIMEOUT_SECONDS", "60")))
    static_dir: Path = HERE / "static"
    # Map engine when the URL gives none (?map=leaflet|google overrides it).
    map_engine: str = field(default_factory=lambda: _env("WEBTRIS_MAP_ENGINE", "leaflet").lower())
    # Google Maps JavaScript API. The key is a browser key: the page receives it
    # from /api/config, as any Google Maps page does, so restrict it by HTTP
    # referrer in Google Cloud Console. DEMO_MAP_ID is Google's testing Map ID;
    # AdvancedMarkerElement will not render without a Map ID.
    google_api_key: str = field(default_factory=lambda: _env("WEBTRIS_MAP_GOOGLE_API_KEY", ""))
    google_map_id: str = field(default_factory=lambda: _env("WEBTRIS_MAP_GOOGLE_MAP_ID", "DEMO_MAP_ID"))
    # Background maps. All three are keyless; check each provider's terms before
    # using them beyond local, low-volume use. (CARTO's basemaps now need a key.)
    basemaps: tuple[Basemap, ...] = field(
        default_factory=lambda: (
            Basemap(
                "Light",
                _env(
                    "WEBTRIS_MAP_TILES_LIGHT",
                    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
                ),
                "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community",
                16,
                _env(
                    "WEBTRIS_MAP_TILES_LIGHT_LABELS",
                    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
                ),
            ),
            Basemap(
                "Streets",
                _env("WEBTRIS_MAP_TILES_STREETS", "https://tile.openstreetmap.org/{z}/{x}/{y}.png"),
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                19,
            ),
            Basemap(
                "Satellite",
                _env(
                    "WEBTRIS_MAP_TILES_SATELLITE",
                    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                ),
                "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
                19,
            ),
        )
    )


def load() -> Settings:
    """Build the settings from the current environment."""
    return Settings()
