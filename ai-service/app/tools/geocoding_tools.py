"""Global, ambiguity-aware location search powered by Open-Meteo Geocoding."""

from typing import Any, Dict, List, Optional, Tuple

import httpx

from ..config import settings


class AmbiguousLocationError(ValueError):
    def __init__(self, query: str, candidates: List[Dict[str, Any]]):
        self.query = query
        self.candidates = candidates
        labels = [", ".join(part for part in (item.get("name"), item.get("admin1"), item.get("country")) if part) for item in candidates]
        super().__init__(f"Please clarify which {query} you mean: " + "; ".join(labels))


async def search_locations(location_name: str, country_code: Optional[str] = None) -> List[Dict[str, Any]]:
    query = (location_name or "").strip()
    if len(query) < 2:
        return []
    params = {"name": query, "count": 10, "language": "en", "format": "json"}
    if country_code:
        params["countryCode"] = country_code.upper()
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(settings.GEOCODING_API_URL, params=params)
        response.raise_for_status()
        body = response.json()
    results = []
    for item in body.get("results") or []:
        latitude = item.get("latitude")
        longitude = item.get("longitude")
        if not isinstance(latitude, (int, float)) or not -90 <= latitude <= 90:
            continue
        if not isinstance(longitude, (int, float)) or not -180 <= longitude <= 180:
            continue
        results.append({
            "id": item.get("id"),
            "name": item.get("name"),
            "latitude": float(latitude),
            "longitude": float(longitude),
            "elevation": item.get("elevation"),
            "feature_code": item.get("feature_code"),
            "country_code": item.get("country_code"),
            "country": item.get("country"),
            "admin1": item.get("admin1"),
            "admin2": item.get("admin2"),
            "timezone": item.get("timezone"),
            "population": item.get("population"),
        })
    return results


async def geocode_location(location_name: str, country_code: Optional[str] = None) -> Tuple[float, float, str]:
    query = (location_name or "").strip()
    if not query:
        raise ValueError("A location name or explicit coordinates are required")
    results = await search_locations(query, country_code)
    if not results:
        raise ValueError(f"Open-Meteo could not find a supported location matching: {query}")

    exact = [item for item in results if item["name"].casefold() == query.casefold()]
    candidates = exact if exact else results
    if len(candidates) != 1:
        raise AmbiguousLocationError(query, candidates[:5])

    selected = candidates[0]
    label = ", ".join(part for part in (selected["name"], selected.get("admin1"), selected.get("country")) if part)
    return selected["latitude"], selected["longitude"], label
