"""Validated Open-Meteo tools and real trained-model adapters (no fabricated fallback data)."""

from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from ..config import settings
from .geocoding_tools import geocode_location

WMO_CODE_MAP = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog", 51: "Light drizzle", 53: "Moderate drizzle",
    55: "Dense drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Slight rain", 63: "Moderate rain", 65: "Heavy rain", 66: "Freezing rain",
    67: "Freezing rain", 71: "Slight snow", 73: "Moderate snow", 75: "Heavy snow",
    77: "Snow grains", 80: "Slight rain showers", 81: "Moderate rain showers",
    82: "Violent rain showers", 85: "Slight snow showers", 86: "Heavy snow showers",
    95: "Thunderstorm", 96: "Thunderstorm with slight hail", 99: "Thunderstorm with heavy hail",
}


def decode_wmo(code: Optional[int]) -> str:
    return WMO_CODE_MAP.get(code, "Weather unavailable")


def _validate_coordinates(latitude: Optional[float], longitude: Optional[float]) -> None:
    if latitude is None or longitude is None:
        raise ValueError("A resolved location or both latitude and longitude are required")
    if not -90 <= float(latitude) <= 90 or not -180 <= float(longitude) <= 180:
        raise ValueError("Latitude/longitude is outside valid WGS84 bounds")


async def _coordinates(location_name: Optional[str], latitude: Optional[float], longitude: Optional[float]) -> Tuple[float, float, str]:
    formatted = (location_name or "").strip()
    if latitude is None and longitude is None:
        if not formatted:
            raise ValueError("Provide a location or explicit coordinates")
        latitude, longitude, formatted = await geocode_location(formatted)
    _validate_coordinates(latitude, longitude)
    return float(latitude), float(longitude), formatted or "Selected coordinates"


async def _get_json(url: str, params: Dict[str, Any]) -> Dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(url, params=params)
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise RuntimeError("Open-Meteo data is temporarily unavailable") from exc
    if not isinstance(data, dict):
        raise RuntimeError("Open-Meteo returned an invalid response")
    return data


async def get_current_weather(
    location_name: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    units: str = "metric",
) -> Dict[str, Any]:
    lat, lon, name = await _coordinates(location_name, latitude, longitude)
    temp_unit = "fahrenheit" if units == "imperial" else "celsius"
    wind_unit = "mph" if units == "imperial" else "kmh"
    data = await _get_json(f"{settings.OPEN_METEO_BASE_URL}/forecast", {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
        "timezone": "auto",
        "temperature_unit": temp_unit,
        "wind_speed_unit": wind_unit,
    })
    current = data.get("current") or {}
    code = current.get("weather_code")
    return {
        "location": name,
        "latitude": lat,
        "longitude": lon,
        "temperature": current.get("temperature_2m"),
        "feels_like": current.get("apparent_temperature"),
        "humidity": current.get("relative_humidity_2m"),
        "rainfall": current.get("precipitation"),
        "rain": current.get("rain"),
        "wind_speed": current.get("wind_speed_10m"),
        "wind_direction_degrees": current.get("wind_direction_10m"),
        "wind_gusts": current.get("wind_gusts_10m"),
        "surface_pressure": current.get("surface_pressure"),
        "cloud_cover": current.get("cloud_cover"),
        "weather_code": code,
        "condition": decode_wmo(code),
        "timezone": data.get("timezone"),
        "units": data.get("current_units", {}),
        "source": "Open-Meteo Forecast API",
        "timestamp": current.get("time"),
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }


async def get_weather_forecast(
    location_name: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    days: int = 3,
    variables: Optional[List[str]] = None,
) -> Dict[str, Any]:
    lat, lon, name = await _coordinates(location_name, latitude, longitude)
    days = max(1, min(int(days), 16))
    requested = set(variables or [])
    daily_variables = [
        "weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_sum",
        "precipitation_probability_max", "wind_speed_10m_max", "sunrise", "sunset",
    ]
    hourly_variables = [
        "temperature_2m", "relative_humidity_2m", "precipitation_probability", "precipitation",
        "weather_code", "wind_speed_10m", "wind_direction_10m", "uv_index",
    ]
    if requested:
        daily_variables = [item for item in daily_variables if item in requested or item in ("weather_code", "temperature_2m_max", "temperature_2m_min")]
    data = await _get_json(f"{settings.OPEN_METEO_BASE_URL}/forecast", {
        "latitude": lat,
        "longitude": lon,
        "daily": ",".join(daily_variables),
        "hourly": ",".join(hourly_variables),
        "forecast_days": days,
        "timezone": "auto",
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
    })
    daily = data.get("daily") or {}
    hourly = data.get("hourly") or {}
    dates = daily.get("time") or []
    daily_forecasts = []
    for index, forecast_date in enumerate(dates):
        code = (daily.get("weather_code") or [None] * len(dates))[index]
        daily_forecasts.append({
            "date": forecast_date,
            "day_offset": index,
            "temperature_max": (daily.get("temperature_2m_max") or [None] * len(dates))[index],
            "temperature_min": (daily.get("temperature_2m_min") or [None] * len(dates))[index],
            "precipitation_sum_mm": (daily.get("precipitation_sum") or [None] * len(dates))[index],
            "precipitation_probability": (daily.get("precipitation_probability_max") or [None] * len(dates))[index],
            "wind_speed_max_kmh": (daily.get("wind_speed_10m_max") or [None] * len(dates))[index],
            "sunrise": (daily.get("sunrise") or [None] * len(dates))[index],
            "sunset": (daily.get("sunset") or [None] * len(dates))[index],
            "weather_code": code,
            "condition": decode_wmo(code),
        })
    hourly_forecasts = []
    for index, forecast_time in enumerate(hourly.get("time") or []):
        code = (hourly.get("weather_code") or [None] * len(hourly.get("time") or []))[index]
        hourly_forecasts.append({
            "time": forecast_time,
            "temperature": (hourly.get("temperature_2m") or [None] * len(hourly["time"]))[index],
            "humidity": (hourly.get("relative_humidity_2m") or [None] * len(hourly["time"]))[index],
            "precipitation_probability": (hourly.get("precipitation_probability") or [None] * len(hourly["time"]))[index],
            "precipitation_mm": (hourly.get("precipitation") or [None] * len(hourly["time"]))[index],
            "weather_code": code,
            "condition": decode_wmo(code),
            "wind_speed_kmh": (hourly.get("wind_speed_10m") or [None] * len(hourly["time"]))[index],
            "wind_direction_degrees": (hourly.get("wind_direction_10m") or [None] * len(hourly["time"]))[index],
            "uv_index": (hourly.get("uv_index") or [None] * len(hourly["time"]))[index],
        })
    return {
        "location": name,
        "latitude": lat,
        "longitude": lon,
        "timezone": data.get("timezone"),
        "forecast_days": len(daily_forecasts),
        "daily": daily_forecasts,
        "hourly": hourly_forecasts,
        "units": {"temperature": "°C", "precipitation": "mm", "wind_speed": "km/h"},
        "source": "Open-Meteo Forecast API",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


async def get_hourly_forecast(location_name: Optional[str] = None, latitude: Optional[float] = None, longitude: Optional[float] = None, hours: int = 24) -> Dict[str, Any]:
    bundle = await get_weather_forecast(location_name, latitude, longitude, days=2)
    bundle["hourly"] = bundle["hourly"][:max(1, min(int(hours), 48))]
    return bundle


async def get_air_quality(location_name: Optional[str] = None, latitude: Optional[float] = None, longitude: Optional[float] = None) -> Dict[str, Any]:
    lat, lon, name = await _coordinates(location_name, latitude, longitude)
    data = await _get_json(settings.AIR_QUALITY_API_URL, {
        "latitude": lat,
        "longitude": lon,
        "current": "pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi",
        "timezone": "auto",
    })
    return {"location": name, "latitude": lat, "longitude": lon, "timezone": data.get("timezone"), "current": data.get("current"), "units": data.get("current_units"), "source": "Open-Meteo Air Quality API", "retrieved_at": datetime.now(timezone.utc).isoformat()}


async def get_historical_weather(location_name: Optional[str] = None, latitude: Optional[float] = None, longitude: Optional[float] = None, start_date: Optional[str] = None, end_date: Optional[str] = None) -> Dict[str, Any]:
    lat, lon, name = await _coordinates(location_name, latitude, longitude)
    end = date.fromisoformat(end_date) if end_date else date.today() - timedelta(days=1)
    start = date.fromisoformat(start_date) if start_date else end - timedelta(days=6)
    if start > end or (end - start).days > 366:
        raise ValueError("Historical date range must be ordered and no longer than 367 days")
    data = await _get_json(settings.HISTORICAL_API_URL, {
        "latitude": lat,
        "longitude": lon,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "daily": "weather_code,temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max",
        "timezone": "auto",
    })
    return {"location": name, "latitude": lat, "longitude": lon, "timezone": data.get("timezone"), "daily": data.get("daily"), "units": data.get("daily_units"), "source": "Open-Meteo Historical Weather API", "retrieved_at": datetime.now(timezone.utc).isoformat()}


async def compare_locations(locations: List[str]) -> Dict[str, Any]:
    if not locations or len(locations) < 2 or len(locations) > 5:
        raise ValueError("Provide between two and five location names to compare")
    rows = []
    for name in locations:
        rows.append(await get_current_weather(location_name=name))
    return {"locations": rows, "source": "Open-Meteo Forecast API", "retrieved_at": datetime.now(timezone.utc).isoformat()}


async def get_weather_risks(location_name: Optional[str] = None, latitude: Optional[float] = None, longitude: Optional[float] = None) -> Dict[str, Any]:
    current = await get_current_weather(location_name, latitude, longitude)
    risks = []
    temp = current.get("temperature")
    wind = current.get("wind_speed")
    precip = current.get("rainfall")
    if temp is not None and temp >= 40:
        risks.append({"type": "heat", "level": "elevated", "basis": f"Forecast temperature {temp}°C"})
    if wind is not None and wind >= 40:
        risks.append({"type": "wind", "level": "elevated", "basis": f"Forecast wind {wind} km/h"})
    if precip is not None and precip >= 20:
        risks.append({"type": "precipitation", "level": "elevated", "basis": f"Current model precipitation {precip} mm"})
    return {"location": current["location"], "risks": risks, "official_warning_status": "not_checked", "disclaimer": "This is a simple threshold-based screening, not an official warning or verified hazard bulletin.", "source": current["source"], "timestamp": current["timestamp"]}


async def get_weathergpt_ml_forecast(location_name: Optional[str] = None, latitude: Optional[float] = None, longitude: Optional[float] = None) -> Dict[str, Any]:
    lat, lon, name = await _coordinates(location_name, latitude, longitude)
    try:
        from src.weathergpt_live_features import get_live_weathergpt_forecast
        result = get_live_weathergpt_forecast((lat, lon), include_risk_assessment=True)
    except Exception as exc:
        raise RuntimeError("Existing XGBoost/LightGBM prediction pipeline is unavailable") from exc
    forecast = result.get("forecast_6h") or {}
    return {
        "location": result.get("city") or name,
        "coordinates": result.get("coordinates") or {"latitude": lat, "longitude": lon},
        "forecast_horizon": "6 hours",
        "target_time": forecast.get("target_time"),
        "predicted_temperature_c": forecast.get("predicted_temperature_c"),
        "rain_probability": forecast.get("rain_probability"),
        "rain_predicted": forecast.get("rain_predicted"),
        "predicted_rainfall_mm": forecast.get("predicted_rainfall_mm"),
        "current_observation": result.get("current_observation"),
        "risk_assessment": result.get("risk_assessment"),
        "source": "Existing WeatherGPT XGBoost/LightGBM models with Open-Meteo input features",
        "prediction_type": "machine_learning_prediction",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


async def get_nwp_model_consensus(location_name: Optional[str] = None, latitude: Optional[float] = None, longitude: Optional[float] = None) -> Dict[str, Any]:
    lat, lon, name = await _coordinates(location_name, latitude, longitude)
    try:
        from src.weathergpt_nwp_consensus import evaluate_nwp_consensus
        result = evaluate_nwp_consensus((lat, lon))
    except Exception as exc:
        raise RuntimeError("NWP consensus could not be calculated from available model data") from exc
    return {
        "location": result.get("city") or name,
        "coordinates": result.get("coordinates"),
        "forecast_target_time": result.get("forecast_target_time"),
        "consensus_confidence_pct": result.get("consensus_confidence_pct"),
        "consensus_status": result.get("consensus_status"),
        "consensus_description": result.get("consensus_description"),
        "models_evaluated": result.get("models", []),
        "ensemble_summary": result.get("ensemble_summary", {}),
        "anomalies_detected": result.get("anomalies_detected", []),
        "source": "WeatherGPT NWP Consensus Engine",
        "prediction_type": "multi_model_consensus",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
