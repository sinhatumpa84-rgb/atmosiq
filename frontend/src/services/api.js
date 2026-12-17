import axios from 'axios';
import {
  getForecastBundle,
  searchLocations,
  getAirQuality,
  getHistoricalWeather,
  reverseGeocode
} from './openMeteo';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  'http://localhost:5000/api/v1'
).replace(/\/$/, '');

export const getApiBaseUrl = () => API_BASE_URL;

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Attach stored JWT Token to all outgoing requests
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('weathergpt_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

/** Production weather and location services powered directly by Open-Meteo. */
export const weatherService = {
  getCurrentWeather: async (cityOrLocation = 'Selected location', lat, lon) => {
    const requestedLocation = typeof cityOrLocation === 'object' && cityOrLocation !== null
      ? cityOrLocation
      : { name: cityOrLocation };
    const cityName = requestedLocation.name || requestedLocation.cityName || requestedLocation.city || 'Selected location';
    lat = lat ?? requestedLocation.latitude;
    lon = lon ?? requestedLocation.longitude;
    if (lat == null || lon == null) {
      const results = await searchLocations(cityName, { countryCode: requestedLocation.countryCode });
      if (!results.length) throw new Error(`Location not found: ${cityName}`);
      const exactMatches = results.filter((result) => result.name.toLowerCase() === cityName.trim().toLowerCase());
      const candidates = exactMatches.length ? exactMatches : results;
      if (candidates.length !== 1) {
        throw new Error(`Multiple locations match “${cityName}”. Search and select a specific result.`);
      }
      Object.assign(requestedLocation, candidates[0]);
      lat = candidates[0].latitude;
      lon = candidates[0].longitude;
    }
    const data = await getForecastBundle(lat, lon, cityName);
    const [reverse, airQuality] = await Promise.all([
      requestedLocation.country || requestedLocation.admin1
        ? Promise.resolve({ city: cityName, region: requestedLocation.admin1 || '', country: requestedLocation.country || '' })
        : reverseGeocode(lat, lon),
      getAirQuality(lat, lon).catch(() => null)
    ]);
    data.city = cityName === 'My location' ? reverse.city : cityName;
    data.region = reverse.region;
    data.country = reverse.country;
    data.location = {
      ...requestedLocation,
      name: data.city,
      latitude: lat,
      longitude: lon,
      country: requestedLocation.country || reverse.country,
      admin1: requestedLocation.admin1 || reverse.region
    };
    if (airQuality) {
      data.aqi = airQuality.us_aqi ?? airQuality.european_aqi ?? null;
      data.aqiStatus = data.aqi == null ? null : data.aqi <= 50 ? 'Good' : data.aqi <= 100 ? 'Moderate' : data.aqi <= 150 ? 'Unhealthy for sensitive groups' : data.aqi <= 200 ? 'Unhealthy' : 'Very unhealthy';
      data.airQuality = airQuality;
    }
    return data;
  },
  getHourlyForecast: async (cityName, lat, lon) => {
    const data = await weatherService.getCurrentWeather(cityName, lat, lon);
    return data.hourly;
  },
  getDailyForecast: async (cityName, lat, lon) => {
    const data = await weatherService.getCurrentWeather(cityName, lat, lon);
    return data.daily;
  },
  getForecast: async (cityName, lat, lon, days = 7) => {
    const data = await weatherService.getCurrentWeather(cityName, lat, lon);
    return { ...data, forecasts: data.daily.slice(0, days), hourly: data.hourly };
  },
  geocode: async (query, options) => searchLocations(query, options),
  getAirQuality: async (lat, lon) => getAirQuality(lat, lon),
  getHistoricalWeather: async (lat, lon, from, to) => getHistoricalWeather(lat, lon, from, to)
};

export const airQualityService = {
  getAirQuality: (lat, lon) => getAirQuality(lat, lon)
};

export const historicalWeatherService = {
  getHistory: (lat, lon, from, to) => getHistoricalWeather(lat, lon, from, to)
};

/**
 * Alerts & GIS Geospatial Service
 */
export const alertService = {
  getAlerts: async (params = {}) => {
    const response = await apiClient.get('/alerts', { params });
    return response.data.data;
  },

  getGisLayers: async () => {
    const response = await apiClient.get('/alerts/gis/layers');
    return response.data.data;
  },

  checkLocationHazard: async (lat, lon) => {
    const response = await apiClient.get('/alerts/hazard/check', { params: { lat, lon } });
    return response.data.data;
  },

  getNearbyAlerts: async (lat, lon, radiusKm = 100) => {
    const response = await apiClient.get('/alerts/nearby', { params: { lat, lon, radiusKm } });
    return response.data.data;
  },

  ingestCapAlert: async (capData) => {
    const response = await apiClient.post('/alerts/cap/ingest', capData);
    return response.data.data;
  },

  createAlert: async (alertData) => {
    const response = await apiClient.post('/alerts', alertData);
    return response.data.data;
  },

  getPreferences: async () => {
    try {
      const response = await apiClient.get('/alerts/preferences');
      return response.data.data;
    } catch (err) {
      return {
        alertTypes: ['cyclone', 'flood', 'heatwave', 'thunderstorm'],
        notificationChannels: ['in-app', 'push'],
        enabled: true
      };
    }
  },

  updatePreferences: async (preferences) => {
    const response = await apiClient.post('/alerts/preferences', preferences);
    return response.data.data;
  }
};

/**
 * Chat & Conversational AI Service
 */
export const chatService = {
  sendMessage: async ({ message, latitude, longitude, language = 'en', conversationId = null }) => {
    const response = await apiClient.post('/chat', {
      message,
      latitude,
      longitude,
      language,
      conversationId
    });
    return response.data.data;
  },

  getConversations: async () => {
    const response = await apiClient.get('/chat/conversations');
    return response.data.data || [];
  },

  getHistory: async (conversationId) => {
    const response = await apiClient.get(`/chat/history/${conversationId}`);
    return response.data.data || [];
  },

  deleteConversation: async (conversationId) => {
    const response = await apiClient.delete(`/chat/conversations/${conversationId}`);
    return response.data.data;
  }
};

/**
 * Climate Trends & Historical Analytics Service
 */
export const climateService = {
  getClimateTrends: async (lat, lon, years = 10) => {
    const params = lat !== undefined && lon !== undefined ? { lat, lon, years } : { years };
    const response = await apiClient.get('/climate/trends', { params });
    return response.data.data;
  }
};

/**
 * Authentication & User Profile Service
 */
export const authService = {
  login: async (email, password) => {
    const response = await apiClient.post('/auth/login', { email, password });
    const data = response.data.data;
    if (data.token) {
      localStorage.setItem('weathergpt_token', data.token);
    }
    return data;
  },

  signup: async (userData) => {
    const response = await apiClient.post('/auth/signup', userData);
    const data = response.data.data;
    if (data.token) {
      localStorage.setItem('weathergpt_token', data.token);
    }
    return data;
  },

  getMe: async () => {
    try {
      const response = await apiClient.get('/auth/me');
      return response.data.data?.user || response.data.data;
    } catch (err) {
      return null;
    }
  },

  updateMe: async (updateData) => {
    const response = await apiClient.put('/auth/me', updateData);
    return response.data.data?.user || response.data.data;
  },

  logout: async () => {
    try {
      await apiClient.post('/auth/logout');
    } catch (err) {
      // Ignore network errors on logout
    } finally {
      localStorage.removeItem('weathergpt_token');
    }
  }
};

/**
 * Saved Locations CRUD Service
 */
export const locationService = {
  getLocations: async () => {
    const response = await apiClient.get('/locations');
    return response.data.data || [];
  },

  createLocation: async (locationData) => {
    const response = await apiClient.post('/locations', locationData);
    return response.data.data;
  },

  updateLocation: async (id, locationData) => {
    const response = await apiClient.put(`/locations/${id}`, locationData);
    return response.data.data;
  },

  deleteLocation: async (id) => {
    const response = await apiClient.delete(`/locations/${id}`);
    return response.data.data;
  }
};

export default apiClient;
