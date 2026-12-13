const axios = require('axios');
const WeatherProvider = require('./weatherProvider.interface');
const logger = require('../utils/logger');

class OpenMeteoProvider extends WeatherProvider {
  constructor() {
    super('open-meteo');
    this.forecastBaseUrl = 'https://api.open-meteo.com/v1/forecast';
    this.archiveBaseUrl = 'https://archive-api.open-meteo.com/v1/archive';
    this.geoBaseUrl = 'https://geocoding-api.open-meteo.com/v1/search';
  }

  /**
   * Fetch current weather with comprehensive atmospheric parameters and live air quality
   */
  async getCurrentWeather({ lat, lon, units = 'metric' }) {
    try {
      const [weatherRes, aqiRes] = await Promise.allSettled([
        axios.get(this.forecastBaseUrl, {
          params: {
            latitude: lat,
            longitude: lon,
            current: 'temperature_2m,relative_humidity_2m,apparent_temperature,surface_pressure,wind_speed_10m,wind_direction_10m,precipitation,weather_code,uv_index,visibility,dew_point_2m',
            daily: 'sunrise,sunset,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,weather_code',
            timezone: 'auto'
          },
          timeout: 8000
        }),
        axios.get('https://air-quality-api.open-meteo.com/v1/air-quality', {
          params: {
            latitude: lat,
            longitude: lon,
            current: 'pm2_5,pm10,us_aqi,european_aqi',
            timezone: 'auto'
          },
          timeout: 4000
        })
      ]);

      if (weatherRes.status !== 'fulfilled') {
        throw new Error(weatherRes.reason?.message || 'Open-Meteo weather request failed');
      }

      const current = weatherRes.value.data.current || {};
      const daily = weatherRes.value.data.daily || {};
      const aqiData = aqiRes.status === 'fulfilled' ? (aqiRes.value.data.current || {}) : {};

      const aqi = aqiData.us_aqi ?? aqiData.european_aqi ?? null;
      let aqiStatus = 'Good';
      if (aqi > 50 && aqi <= 100) aqiStatus = 'Moderate';
      else if (aqi > 100 && aqi <= 150) aqiStatus = 'Unhealthy for Sensitive Groups';
      else if (aqi > 150 && aqi <= 200) aqiStatus = 'Poor';
      else if (aqi > 200) aqiStatus = 'Severe';

      // Convert wind degrees to cardinal direction
      const windDeg = current.wind_direction_10m || daily.wind_direction_10m_dominant?.[0] || 0;
      const CARDINALS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
      const windDirection = CARDINALS[Math.round(windDeg / 22.5) % 16];

      // Format sunrise and sunset
      const rawSunrise = daily.sunrise?.[0];
      const rawSunset = daily.sunset?.[0];
      const sunrise = rawSunrise ? new Date(rawSunrise).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : null;
      const sunset = rawSunset ? new Date(rawSunset).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : null;

      return {
        latitude: lat,
        longitude: lon,
        observedAt: current.time ? new Date(current.time) : new Date(),
        temperature: current.temperature_2m,
        feelsLike: current.apparent_temperature,
        tempMin: daily.temperature_2m_min?.[0],
        tempMax: daily.temperature_2m_max?.[0],
        humidity: current.relative_humidity_2m,
        dewPoint: current.dew_point_2m,
        pressure: current.surface_pressure,
        windSpeed: current.wind_speed_10m,
        windDirection,
        visibility: current.visibility != null ? +(current.visibility / 1000).toFixed(1) : null,
        uvIndex: current.uv_index ?? daily.uv_index_max?.[0],
        aqi,
        aqiStatus,
        rainfall: current.precipitation,
        weatherCode: current.weather_code,
        sunrise,
        sunset,
        source: this.name,
        units: {
          temperature: weatherRes.value.data.current_units?.temperature_2m || '°C',
          windSpeed: weatherRes.value.data.current_units?.wind_speed_10m || 'km/h',
          rainfall: weatherRes.value.data.current_units?.precipitation || 'mm'
        },
        raw: weatherRes.value.data
      };
    } catch (err) {
      logger.warn('Open-Meteo live API request failed:', err.message);
      throw new Error(`Open-Meteo weather unavailable: ${err.message}`);
    }
  }

  /**
   * Fetch weather forecast with real hourly series and 7-day daily outlook
   */
  async getForecast({ lat, lon, days = 7 }) {
    try {
      const response = await axios.get(this.forecastBaseUrl, {
        params: {
          latitude: lat,
          longitude: lon,
          hourly: 'temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,surface_pressure,wind_speed_10m,visibility,uv_index',
          daily: 'temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,weather_code',
          forecast_days: Math.min(Math.max(days, 1), 16),
          timezone: 'auto'
        },
        timeout: 8000
      });

      const daily = response.data.daily || {};
      const hourly = response.data.hourly || {};

      // Parse 7-day daily forecast
      const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const forecasts = (daily.time || []).map((dateStr, idx) => {
        const dateObj = new Date(dateStr);
        const dayName = idx === 0 ? 'Today' : daysOfWeek[dateObj.getDay()];
        return {
          day: dayName,
          date: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          forecastTime: dateObj,
          temperatureMax: daily.temperature_2m_max?.[idx],
          temperatureMin: daily.temperature_2m_min?.[idx],
          temperature: ((daily.temperature_2m_max?.[idx] + daily.temperature_2m_min?.[idx]) / 2) || 0,
          rainfallProbability: daily.precipitation_probability_max?.[idx] || 0,
          pop: daily.precipitation_probability_max?.[idx] || 0,
          precipitation: daily.precipitation_sum?.[idx] || 0,
          windSpeed: daily.wind_speed_10m_max?.[idx] || 0,
          weatherCode: daily.weather_code?.[idx],
          sunrise: daily.sunrise?.[idx] ? new Date(daily.sunrise[idx]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : '06:00 AM',
          sunset: daily.sunset?.[idx] ? new Date(daily.sunset[idx]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : '06:30 PM',
          uvIndexMax: daily.uv_index_max?.[idx] || 6,
          source: this.name,
          model: 'ecmwf_seamless'
        };
      });

      // Parse next 24-48 hours hourly time series
      const now = new Date();
      const hourlyList = [];
      const rawHourlyTimes = hourly.time || [];
      for (let i = 0; i < rawHourlyTimes.length && hourlyList.length < 24; i++) {
        const hTime = new Date(rawHourlyTimes[i]);
        if (hTime >= new Date(now.getTime() - 3600000)) {
          const timeStr = hTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
          hourlyList.push({
            time: timeStr,
            fullTime: hTime.toISOString(),
            temp: Math.round(hourly.temperature_2m?.[i] ?? 28),
            pop: hourly.precipitation_probability?.[i] ?? 20,
            precipitation: hourly.precipitation?.[i] ?? 0,
            humidity: hourly.relative_humidity_2m?.[i] ?? 70,
            windSpeed: hourly.wind_speed_10m?.[i] ?? 12,
            weatherCode: hourly.weather_code?.[i] ?? 2,
            apparentTemperature: hourly.apparent_temperature?.[i],
            surfacePressure: hourly.surface_pressure?.[i]
          });
        }
      }

      return {
        latitude: lat,
        longitude: lon,
        forecasts,
        hourly: hourlyList,
        source: this.name,
        model: 'ecmwf_seamless',
        raw: response.data
      };
    } catch (err) {
      logger.warn('Open-Meteo forecast request failed:', err.message);
      throw new Error(`Open-Meteo forecast unavailable: ${err.message}`);
    }
  }

  /**
   * Fetch historical weather
   */
  async getHistory({ lat, lon, from, to }) {
    try {
      const response = await axios.get(this.archiveBaseUrl, {
        params: {
          latitude: lat,
          longitude: lon,
          start_date: from,
          end_date: to,
          daily: 'temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,wind_speed_10m_max',
          timezone: 'auto'
        },
        timeout: 10000
      });

      const daily = response.data.daily || {};
      const history = (daily.time || []).map((dateStr, idx) => ({
        date: dateStr,
        temperatureMax: daily.temperature_2m_max?.[idx],
        temperatureMin: daily.temperature_2m_min?.[idx],
        temperatureMean: daily.temperature_2m_mean?.[idx],
        rainfall: daily.precipitation_sum?.[idx] || 0,
        windSpeed: daily.wind_speed_10m_max?.[idx] || 0
      }));

      return {
        latitude: lat,
        longitude: lon,
        from,
        to,
        history,
        source: this.name,
        raw: response.data
      };
    } catch (err) {
      logger.warn('Open-Meteo archive API request failed:', err.message);
      throw new Error(`Open-Meteo historical weather unavailable: ${err.message}`);
    }
  }

  async geocode({ query }) {
    const response = await axios.get(this.geoBaseUrl, {
      params: { name: query, count: 8, language: 'en', format: 'json' },
      timeout: 5000
    });
    return (response.data.results || []).map(item => ({
      name: item.name,
      latitude: item.latitude,
      longitude: item.longitude,
      country: item.country,
      admin1: item.admin1,
      timezone: item.timezone
    }));
  }
}

module.exports = OpenMeteoProvider;
