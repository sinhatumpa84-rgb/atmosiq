import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { weatherService } from '../../services/api';
import { INDIAN_CITIES, DEFAULT_CITY } from '../../config/constants';

const getInitialLocation = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('atmosiq_selected_location'));
    if (saved?.name) return saved;
  } catch {}
  return { name: DEFAULT_CITY, country: 'India', countryCode: 'IN', persistedDefault: true };
};

export const fetchWeatherThunk = createAsyncThunk(
  'weather/fetchWeather',
  async (cityOrPayload, { rejectWithValue }) => {
    try {
      const requestedLocation = typeof cityOrPayload === 'string'
        ? { name: cityOrPayload }
        : { ...(cityOrPayload || {}) };
      requestedLocation.name = requestedLocation.cityName || requestedLocation.city || requestedLocation.name || DEFAULT_CITY;
      requestedLocation.latitude = requestedLocation.latitude ?? requestedLocation.lat;
      requestedLocation.longitude = requestedLocation.longitude ?? requestedLocation.lon;
      const data = await weatherService.getCurrentWeather(requestedLocation);
      return {
        cityName: data?.city || requestedLocation.name,
        data,
        location: data?.location || {
          ...requestedLocation,
          name: data?.city || requestedLocation.name,
          latitude: data?.coordinates?.lat,
          longitude: data?.coordinates?.lon
        }
      };
    } catch (err) {
      return rejectWithValue(err?.message || 'Weather data could not be loaded');
    }
  }
);

const initialLocation = getInitialLocation();
const weatherSlice = createSlice({
  name: 'weather',
  initialState: {
    selectedCity: initialLocation.name,
    selectedLocation: initialLocation,
    weatherData: null,
    loading: false,
    error: null,
    currentRequestId: null,
    tempUnit: 'C',
    availableCities: INDIAN_CITIES
  },
  reducers: {
    setSelectedCity(state, action) {
      state.selectedCity = typeof action.payload === 'string' ? action.payload : (action.payload.name || action.payload.city || 'Selected location');
      if (typeof action.payload === 'object') {
        state.selectedLocation = {
          ...action.payload,
          name: state.selectedCity,
          latitude: action.payload.latitude ?? action.payload.lat,
          longitude: action.payload.longitude ?? action.payload.lon,
          country: action.payload.country,
          admin1: action.payload.admin1 || action.payload.region
        };
        localStorage.setItem('atmosiq_selected_location', JSON.stringify(state.selectedLocation));
      }
    },
    setTempUnit(state, action) { state.tempUnit = action.payload; },
    setWeatherData(state, action) {
      state.weatherData = action.payload;
      if (action.payload?.city) state.selectedCity = action.payload.city;
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchWeatherThunk.pending, (state, action) => {
        state.loading = true;
        state.error = null;
        state.currentRequestId = action.meta.requestId;
      })
      .addCase(fetchWeatherThunk.fulfilled, (state, action) => {
        if (state.currentRequestId !== action.meta.requestId) return;
        state.loading = false;
        state.selectedCity = action.payload.cityName;
        state.weatherData = action.payload.data;
        state.selectedLocation = action.payload.location;
        localStorage.setItem('atmosiq_selected_location', JSON.stringify(action.payload.location));
      })
      .addCase(fetchWeatherThunk.rejected, (state, action) => {
        if (state.currentRequestId !== action.meta.requestId) return;
        state.loading = false;
        state.error = action.payload;
      });
  }
});

export const { setSelectedCity, setTempUnit, setWeatherData } = weatherSlice.actions;
export default weatherSlice.reducer;
