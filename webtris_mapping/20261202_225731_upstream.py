"""Read-only access to the live WebTRIS web application, with a disk cache.

The browser cannot call WebTRIS directly from localhost: its endpoints send no
CORS headers. The local server therefore fetches them on the page's behalf.
Only the four endpoints the map needs are reachable (an allowlist, not an open
proxy), and every argument is validated before a URL is built.

Endpoints used by the live map (taken from its JavaScript bundles):
    /MapLayer/GetMapLayer?Id=<1..4>       sites for one layer (MIDAS, TAME, TMU, Legacy)
    /quality/GetMonthlyQuality?siteId=<n> 11 years x 12 months availability (%)
    /quality/GetLargeHeatMap?siteId=<n>   per-day availability for the same 11 years
"""

from __future__ import annotations

import hashlib
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

# Layer ids used by the live site: 1 MIDAS, 2 TAME, 3 TMU, 4 Legacy.
LAYER_IDS = frozenset({1, 2, 3, 4})
USER_AGENT = "webtris-local-map/1.0 (read-only)"


class UpstreamError(Exception):
    """Raised when WebTRIS cannot be reached or returns a non-200 status."""


@dataclass(frozen=True)
class Upstream:
    base_url: str
    cache_dir: Path
    layer_ttl_hours: float
    quality_ttl_hours: float
    timeout_seconds: float

    # -- public endpoints ---------------------------------------------------

    def layer(self, layer_id: int) -> bytes:
        """Sites for one map layer, as the raw JSON WebTRIS returns."""
        if layer_id not in LAYER_IDS:
            raise ValueError(f"unknown layer id {layer_id}")
        return self._cached_get(f"/MapLayer/GetMapLayer?Id={layer_id}", self.layer_ttl_hours)

    def monthly_quality(self, site_id: int) -> bytes:
        """Monthly availability grid for one site (rows = years, columns = months)."""
        return self._cached_get(f"/quality/GetMonthlyQuality?siteId={_site(site_id)}", self.quality_ttl_hours)

    def daily_quality(self, site_id: int) -> bytes:
        """Daily availability for one site, one array of day values per year."""
        return self._cached_get(f"/quality/GetLargeHeatMap?siteId={_site(site_id)}", self.quality_ttl_hours)

    # -- internals ----------------------------------------------------------

    def _cached_get(self, path: str, ttl_hours: float) -> bytes:
        """Return a fresh cached copy if there is one, otherwise fetch and store it.

        A stale copy is still served if WebTRIS is unreachable, so the map keeps
        working offline once it has been loaded once.
        """
        cache_file = self.cache_dir / (hashlib.sha1(path.encode()).hexdigest() + ".json")
        if cache_file.exists() and time.time() - cache_file.stat().st_mtime < ttl_hours * 3600:
            return cache_file.read_bytes()
        try:
            body = self._fetch(path)
        except UpstreamError:
            if cache_file.exists():
                return cache_file.read_bytes()
            raise
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        # Write then rename, so a concurrent reader never sees a half-written file.
        tmp = cache_file.with_suffix(".tmp")
        tmp.write_bytes(body)
        tmp.replace(cache_file)
        return body

    def _fetch(self, path: str) -> bytes:
        request = urllib.request.Request(self.base_url + path, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=self.timeout_seconds) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError) as exc:
            raise UpstreamError(f"{path}: {exc}") from exc


def _site(site_id: int) -> int:
    """WebTRIS site ids are positive integers; anything else never reaches a URL."""
    if not isinstance(site_id, int) or site_id <= 0:
        raise ValueError(f"invalid site id {site_id!r}")
    return site_id
