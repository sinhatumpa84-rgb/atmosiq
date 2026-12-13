import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { weatherService } from '../../services/api';
import { INDIAN_CITIES, DEFAULT_CITY } from '../../config/constants';

const getInitialLocation = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('atmosiq_selected_location'));
    if (saved?.name) return saved;
  } catch {}
  return { name: DEFAULT_CITY, latitude: 19.0760, longitude: 72.8777, persistedDefault: true };
};

export const fetchWeatherThunk = createAsyncThunk(
  'weather/fetchWeather',
  async (cityOrPayload, { rejectWithValue }) => {
    try {
      let cityName = DEFAULT_CITY;
      let lat;
      let lon;
      if (typeof cityOrPayload === 'string') {
        cityName = cityOrPayload;
      } else if (cityOrPayload && typeof cityOrPayload === 'object') {
        cityName = cityOrPayload.cityName || cityOrPayload.city || cityOrPayload.name || DEFAULT_CITY;
        lat = cityOrPayload.lat ?? cityOrPayload.latitude;
        lon = cityOrPayload.lon ?? cityOrPayload.longitude;
      }
      const data = await weatherService.getCurrentWeather(cityName, lat, lon);
      return {
        cityName: data?.city || cityName,
        data,
        location: { name: data?.city || cityName, latitude: data?.coordinates?.lat, longitude: data?.coordinates?.lon }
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
    tempUnit: 'C',
    availableCities: INDIAN_CITIES
  },
  reducers: {
    setSelectedCity(state, action) {
      state.selectedCity = typeof action.payload === 'string' ? action.payload : (action.payload.name || action.payload.city || 'Selected location');
      if (typeof action.payload === 'object') {
        state.selectedLocation = {
          name: state.selectedCity,
          latitude: action.payload.latitude ?? action.payload.lat,
          longitude: action.payload.longitude ?? action.payload.lon,
          country: action.payload.country,
          region: action.payload.admin1 || action.payload.region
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
      .addCase(fetchWeatherThunk.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(fetchWeatherThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.selectedCity = action.payload.cityName;
        state.weatherData = action.payload.data;
        state.selectedLocation = action.payload.location;
        localStorage.setItem('atmosiq_selected_location', JSON.stringify(action.payload.location));
      })
      .addCase(fetchWeatherThunk.rejected, (state, action) => { state.loading = false; state.error = action.payload; });
  }
});

export const { setSelectedCity, setTempUnit, setWeatherData } = weatherSlice.actions;
export default weatherSlice.reducer;
