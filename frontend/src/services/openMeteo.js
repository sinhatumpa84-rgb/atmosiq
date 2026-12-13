const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

const cache = new Map();

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchJson(url, options = {}, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeout || 12000);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`Weather API request failed (${response.status})`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) await delay(350 * 2 ** attempt);
    } finally {
      clearTimeout(timeoutId);
    }
  }
  throw lastError;
}

function cachedGet(key, url, ttl = 5 * 60 * 1000) {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < ttl) return Promise.resolve(cached.value);
  return fetchJson(url).then((value) => {
    cache.set(key, { time: Date.now(), value });
    return value;
  });
}

export const weatherCodeToText = (code) => {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if ([45, 48].includes(code)) return 'Fog';
  if ([51, 53, 55].includes(code)) return 'Drizzle';
  if ([56, 57].includes(code)) return 'Freezing drizzle';
  if ([61, 63, 65].includes(code)) return 'Rain';
  if ([66, 67].includes(code)) return 'Freezing rain';
  if ([71, 73, 75, 77].includes(code)) return 'Snowfall';
  if ([80, 81, 82].includes(code)) return 'Rain showers';
  if ([85, 86].includes(code)) return 'Snow showers';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Weather unavailable';
};

const cardinal = (degrees) => {
  if (degrees == null) return '--';
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((degrees % 360) / 45)) % 8];
};

export async function searchLocations(query) {
  const clean = (query || '').trim();
  if (clean.length < 2) return [];
  const params = new URLSearchParams({ name: clean, count: '8', language: 'en', format: 'json' });
  const data = await cachedGet(`geo:${clean.toLowerCase()}`, `${GEOCODE_URL}?${params}`, 30 * 60 * 1000);
  return (data.results || []).map((item) => ({
    name: item.name,
    latitude: item.latitude,
    longitude: item.longitude,
    country: item.country,
    admin1: item.admin1,
    timezone: item.timezone
  }));
}

export async function reverseGeocode(latitude, longitude) {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`;
  try {
    const data = await cachedGet(`reverse:${latitude.toFixed(3)},${longitude.toFixed(3)}`, url, 24 * 60 * 60 * 1000);
    return {
      city: data.city || data.locality || data.principalSubdivision || 'My location',
      region: data.principalSubdivision || '',
      country: data.countryName || ''
    };
  } catch {
    return { city: 'My location', region: '', country: '' };
  }
}

export async function getForecastBundle(latitude, longitude, locationName = 'Selected location') {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,showers,snowfall,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,visibility,uv_index,dew_point_2m',
    hourly: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,rain,showers,snowfall,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,visibility,uv_index',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,rain_sum,showers_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant',
    timezone: 'auto',
    forecast_days: '16'
  });

  const data = await cachedGet(`forecast:${latitude.toFixed(4)},${longitude.toFixed(4)}`, `${FORECAST_URL}?${params}`, 10 * 60 * 1000);
  const current = data.current || {};
  const daily = data.daily || {};
  const hourly = data.hourly || {};

  const hourlyList = (hourly.time || []).slice(0, 24).map((time, index) => ({
    time: new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
    fullTime: time,
    temp: hourly.temperature_2m?.[index],
    pop: hourly.precipitation_probability?.[index] ?? 0,
    precipitation: hourly.precipitation?.[index] ?? 0,
    humidity: hourly.relative_humidity_2m?.[index],
    windSpeed: hourly.wind_speed_10m?.[index],
    weatherCode: hourly.weather_code?.[index],
    condition: weatherCodeToText(hourly.weather_code?.[index]),
    surfacePressure: hourly.surface_pressure?.[index]
  }));

  const dailyList = (daily.time || []).map((date, index) => ({
    day: index === 0 ? 'Today' : new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short' }),
    date,
    tempMin: daily.temperature_2m_min?.[index],
    tempMax: daily.temperature_2m_max?.[index],
    temperatureMin: daily.temperature_2m_min?.[index],
    temperatureMax: daily.temperature_2m_max?.[index],
    pop: daily.precipitation_probability_max?.[index] ?? 0,
    rainfallProbability: daily.precipitation_probability_max?.[index] ?? 0,
    precipitation: daily.precipitation_sum?.[index] ?? 0,
    windSpeed: daily.wind_speed_10m_max?.[index],
    windDirection: cardinal(daily.wind_direction_10m_dominant?.[index]),
    sunrise: daily.sunrise?.[index],
    sunset: daily.sunset?.[index],
    uvIndexMax: daily.uv_index_max?.[index],
    weatherCode: daily.weather_code?.[index],
    condition: weatherCodeToText(daily.weather_code?.[index])
  }));

  return {
    city: locationName,
    country: '',
    coordinates: { lat: latitude, lon: longitude },
    observedAt: current.time,
    timezone: data.timezone,
    timezoneAbbreviation: data.timezone_abbreviation,
    temp: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    tempMin: daily.temperature_2m_min?.[0],
    tempMax: daily.temperature_2m_max?.[0],
    humidity: current.relative_humidity_2m,
    dewPoint: current.dew_point_2m,
    pressure: current.surface_pressure,
    windSpeed: current.wind_speed_10m,
    windDirection: cardinal(current.wind_direction_10m),
    windDirectionDegrees: current.wind_direction_10m,
    visibility: current.visibility != null ? +(current.visibility / 1000).toFixed(1) : null,
    uvIndex: current.uv_index,
    cloudCover: current.cloud_cover,
    rainfall: current.precipitation ?? current.rain ?? 0,
    weatherCode: current.weather_code,
    condition: weatherCodeToText(current.weather_code),
    isDay: current.is_day,
    sunrise: daily.sunrise?.[0],
    sunset: daily.sunset?.[0],
    hourly: hourlyList,
    daily: dailyList,
    source: 'Open-Meteo Forecast API',
    raw: data
  };
}

export async function getAirQuality(latitude, longitude) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi',
    hourly: 'pm10,pm2_5,us_aqi,european_aqi',
    timezone: 'auto'
  });
  const data = await cachedGet(`aq:${latitude.toFixed(4)},${longitude.toFixed(4)}`, `${AIR_QUALITY_URL}?${params}`, 10 * 60 * 1000);
  return { ...data.current, units: data.current_units, hourly: data.hourly, timezone: data.timezone };
}

export async function getHistoricalWeather(latitude, longitude, from, to) {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    start_date: from,
    end_date: to,
    daily: 'weather_code,temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum,wind_speed_10m_max,wind_direction_10m_dominant',
    timezone: 'auto'
  });
  const data = await cachedGet(`history:${latitude.toFixed(4)},${longitude.toFixed(4)}:${from}:${to}`, `${ARCHIVE_URL}?${params}`, 60 * 60 * 1000);
  const daily = data.daily || {};
  return {
    source: 'Open-Meteo Historical Weather API',
    timezone: data.timezone,
    history: (daily.time || []).map((date, index) => ({
      date,
      temperatureMean: daily.temperature_2m_mean?.[index],
      temperatureMax: daily.temperature_2m_max?.[index],
      temperatureMin: daily.temperature_2m_min?.[index],
      rainfall: daily.precipitation_sum?.[index],
      windSpeed: daily.wind_speed_10m_max?.[index],
      weatherCode: daily.weather_code?.[index],
      condition: weatherCodeToText(daily.weather_code?.[index])
    }))
  };
}
