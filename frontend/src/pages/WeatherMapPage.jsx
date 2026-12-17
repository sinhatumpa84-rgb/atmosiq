import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { alertService } from '../services/api';
import { weatherCodeToText } from '../services/openMeteo';
import { 
  MapContainer, 
  TileLayer, 
  Marker, 
  Popup, 
  GeoJSON,
  useMapEvents,
  useMap
} from 'react-leaflet';
import L from 'leaflet';
import { 
  Map as MapIcon, 
  Layers, 
  CloudRain, 
  Thermometer, 
  Wind, 
  AlertTriangle, 
  Gauge, 
  MapPin, 
  ShieldAlert,
  Activity,
  Compass,
  X,
  Sparkles,
  Info,
  Radio,
  Zap,
  CheckCircle2,
  Navigation,
  Crosshair,
  Maximize2,
  Search,
  LoaderCircle,
  CloudSun,
  Droplets,
  LocateFixed,
  RotateCcw
} from 'lucide-react';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

const weatherGlyph = (code) => {
  if (code === 0) return '☀';
  if ([1, 2].includes(code)) return '🌤';
  if ([3, 45, 48].includes(code)) return '☁';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(code)) return '🌧';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '❄';
  return '•';
};

// Custom weather marker; unavailable data is explicitly labeled, never replaced with a sample value.
const createCustomIcon = (cityName, temperature, condition, weatherCode, isSelected) => {
  const markerName = escapeHtml(cityName);
  const markerTemperature = escapeHtml(temperature);
  const markerCondition = escapeHtml(condition);
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div class="flex items-center space-x-1.5 ${
        isSelected 
          ? 'bg-gradient-to-r from-cyan-500 to-sky-600 border-2 border-white text-white scale-110 shadow-[0_0_20px_rgba(6,182,212,0.8)]' 
          : 'bg-slate-900/95 border border-cyan-500/70 text-white'
      } text-xs px-2.5 py-1 rounded-xl shadow-2xl backdrop-blur-md hover:scale-115 transition-transform">
        <span class="w-2 h-2 rounded-full ${isSelected ? 'bg-white animate-ping' : 'bg-cyan-400 animate-pulse'}"></span>
        <span class="font-bold">${markerName}</span>
        <span class="text-cyan-200 font-black">${markerTemperature}</span>
        <span aria-label="${markerCondition}">${weatherGlyph(weatherCode)}</span>
      </div>
    `,
    iconSize: [190, 36],
    iconAnchor: [95, 18]
  });
};

// Map Click Inspector Component
const MapClickHandler = ({ onMapClick }) => {
  useMapEvents({
    click: (e) => {
      const { lat, lng } = e.latlng;
      onMapClick(lat, lng);
    }
  });
  return null;
};

// Programmatic Map Center Controller
const MapViewUpdater = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.flyTo(center, zoom || 6, { duration: 1.5 });
    }
  }, [center, zoom, map]);
  return null;
};

const MapResizeHandler = () => {
  const map = useMap();
  useEffect(() => {
    const resize = () => map.invalidateSize();
    window.addEventListener('resize', resize);
    document.addEventListener('fullscreenchange', resize);
    return () => {
      window.removeEventListener('resize', resize);
      document.removeEventListener('fullscreenchange', resize);
    };
  }, [map]);
  return null;
};

const MapZoomControls = () => {
  const map = useMap();
  return (
    <div className="absolute right-4 top-24 z-[1000] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
      <button type="button" onClick={() => map.zoomIn()} aria-label="Zoom in" className="h-10 w-10 border-b border-slate-200 text-xl font-bold text-slate-700 hover:bg-slate-50">+</button>
      <button type="button" onClick={() => map.zoomOut()} aria-label="Zoom out" className="h-10 w-10 text-xl font-bold text-slate-700 hover:bg-slate-50">−</button>
    </div>
  );
};

const WeatherMapPage = () => {
  const {
    selectedCity, selectedLocation, setSelectedCity, searchLocations,
    weatherData, weatherLoading, weatherError, formatTemp, setActiveScreen
  } = useApp();

  const [activeLayer, setActiveLayer] = useState('hazards'); // 'hazards' | 'rain' | 'temp' | 'wind' | 'pressure'
  const [geoJsonData, setGeoJsonData] = useState(null);
  const [inspectorData, setInspectorData] = useState(null);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [clickedCoords, setClickedCoords] = useState(null);
  const [mapCenter, setMapCenter] = useState([15, 0]);
  const [mapZoom, setMapZoom] = useState(2);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [basemapError, setBasemapError] = useState(false);
  const [locationError, setLocationError] = useState('');
  const mapFrameRef = useRef(null);

  // 3D Parallax Tilt for Header Card
  const [heroTilt, setHeroTilt] = useState({ x: 0, y: 0, glareX: 50, glareY: 50 });
  const heroCardRef = useRef(null);

  const handleHeroMouseMove = useCallback((e) => {
    if (!heroCardRef.current) return;
    const rect = heroCardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rotateX = ((y / rect.height) - 0.5) * -6;
    const rotateY = ((x / rect.width) - 0.5) * 6;
    const glareX = (x / rect.width) * 100;
    const glareY = (y / rect.height) * 100;
    setHeroTilt({ x: rotateX, y: rotateY, glareX, glareY });
  }, []);

  const handleHeroMouseLeave = () => {
    setHeroTilt({ x: 0, y: 0, glareX: 50, glareY: 50 });
  };

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setSearchResults([]);
      setSearching(false);
      setSearchError('');
      return undefined;
    }
    setSearchResults([]); // Clear stale results when query changes
    setSearching(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchError('');
      try {
        const results = await searchLocations(query, { signal: controller.signal });
        if (!controller.signal.aborted) setSearchResults(results);
      } catch {
        if (!controller.signal.aborted) {
          setSearchResults([]);
          setSearchError('Location search failed. Check your connection and try again.');
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchLocations]);

  useEffect(() => {
    const latitude = Number(selectedLocation?.latitude);
    const longitude = Number(selectedLocation?.longitude);
    if (Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180) {
      setMapCenter([latitude, longitude]);
      setMapZoom(7);
    }
  }, [selectedLocation?.latitude, selectedLocation?.longitude]);

  const selectedCoordinates = selectedLocation && {
    latitude: Number(selectedLocation.latitude),
    longitude: Number(selectedLocation.longitude)
  };
  const selectedCoordinatesValid = Number.isFinite(selectedCoordinates?.latitude) && selectedCoordinates.latitude >= -90 && selectedCoordinates.latitude <= 90 &&
    Number.isFinite(selectedCoordinates?.longitude) && selectedCoordinates.longitude >= -180 && selectedCoordinates.longitude <= 180;
  const weatherMatchesSelected = selectedCoordinatesValid && weatherData?.coordinates &&
    Math.abs(Number(weatherData.coordinates.lat) - selectedCoordinates.latitude) < 1e-7 &&
    Math.abs(Number(weatherData.coordinates.lon) - selectedCoordinates.longitude) < 1e-7;
  const selectedWeather = weatherMatchesSelected ? weatherData : null;

  const selectLocation = (location) => {
    setLocationError('');
    setSearchQuery('');
    setSearchResults([]);
    setSelectedCity(location);
    setMapCenter([location.latitude, location.longitude]);
    setMapZoom(8);
  };

  const locateCurrentPosition = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by this browser. Search for a location instead.');
      return;
    }
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => selectLocation({ name: 'My location', latitude: coords.latitude, longitude: coords.longitude }),
      (error) => {
        const message = error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Search for a location instead.'
          : error.code === error.TIMEOUT
            ? 'Finding your location timed out. Try again or search for a location.'
            : 'Your location is unavailable. Search for a location instead.';
        setLocationError(message);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await mapFrameRef.current?.requestFullscreen?.();
      else await document.exitFullscreen?.();
    } catch {
      setLocationError('Fullscreen mode is unavailable in this browser.');
    }
  };

  const resetMapView = () => {
    if (selectedCoordinatesValid) {
      setMapCenter([selectedCoordinates.latitude, selectedCoordinates.longitude]);
      setMapZoom(7);
    } else {
      setMapCenter([15, 0]);
      setMapZoom(2);
    }
  };

  // Fetch live GeoJSON disaster layers
  useEffect(() => {
    const fetchLayers = async () => {
      try {
        const layers = await alertService.getGisLayers();
        if (layers && layers.features) {
          setGeoJsonData(layers);
        }
      } catch (err) {
        console.warn('Failed to load GIS GeoJSON layers:', err);
      }
    };
    fetchLayers();
  }, []);

  // Handle map click coordinate hazard check
  const handleMapClick = async (lat, lon) => {
    const roundedLat = parseFloat(lat.toFixed(4));
    const roundedLon = parseFloat(lon.toFixed(4));
    setClickedCoords({ lat: roundedLat, lon: roundedLon });
    setInspectorLoading(true);

    try {
      const evaluation = await alertService.checkLocationHazard(roundedLat, roundedLon);
      setInspectorData(evaluation);
    } catch (err) {
      console.warn('Hazard evaluation error:', err);
    } finally {
      setInspectorLoading(false);
    }
  };

  // Quick pan to city
  const handleJumpToCity = (city) => {
    setSearchQuery(city);
    setSearchResults([]);
    setSearchError('');
  };

  // GeoJSON style parser
  const getGeoJsonStyle = (feature) => {
    const severity = feature.properties?.severity?.toLowerCase() || 'warning';
    if (severity === 'extreme' || feature.properties?.color === '#ef4444') {
      return {
        color: '#dc2626',
        fillColor: '#ef4444',
        fillOpacity: 0.4,
        weight: 3,
        dashArray: '5, 5'
      };
    }
    if (severity === 'severe' || feature.properties?.color === '#f97316') {
      return {
        color: '#ea580c',
        fillColor: '#f97316',
        fillOpacity: 0.4,
        weight: 2.5
      };
    }
    return {
      color: '#ca8a04',
      fillColor: '#eab308',
      fillOpacity: 0.3,
      weight: 2
    };
  };

  const onEachGeoJsonFeature = (feature, layer) => {
    const props = feature.properties || {};
    const popupContent = `
      <div style="font-family: sans-serif; font-size: 12px; padding: 6px; min-width: 180px;">
        <div style="font-weight: 900; color: #38bdf8; margin-bottom: 4px; font-size: 14px;">${props.title || 'Disaster Zone'}</div>
        <div style="color: #94a3b8; font-size: 11px; margin-bottom: 6px;">Severity: <strong style="color: ${props.color || '#ef4444'}; text-transform: uppercase; font-weight: 800;">${props.severity || 'High'}</strong></div>
        <div style="color: #f1f5f9; line-height: 1.4; margin-bottom: 8px;">${props.description || 'Hazard polygon area active.'}</div>
        <div style="font-size: 10px; color: #38bdf8; font-weight: 700;">📍 Click anywhere to inspect IMD advisories</div>
      </div>
    `;
    layer.bindPopup(popupContent);
  };

  const layersList = [
    { id: 'hazards', label: 'Disaster Hazard Polygons', icon: AlertTriangle, color: 'text-amber-400', badge: 'GeoJSON' },
    { id: 'rain', label: 'Precipitation at selected point', icon: CloudRain, color: 'text-sky-400', badge: 'Open-Meteo' },
    { id: 'temp', label: 'Temperature at selected point', icon: Thermometer, color: 'text-rose-400', badge: 'Open-Meteo' },
    { id: 'wind', label: 'Wind at selected point', icon: Wind, color: 'text-cyan-400', badge: 'Open-Meteo' },
    { id: 'pressure', label: 'Pressure at selected point', icon: Gauge, color: 'text-purple-400', badge: 'Open-Meteo' },
  ];
  const activeWeatherValue = activeLayer === 'rain'
    ? (selectedWeather?.rainfall == null ? null : `${selectedWeather.rainfall} mm`)
    : activeLayer === 'temp'
      ? (selectedWeather?.temp == null ? null : formatTemp(selectedWeather.temp))
      : activeLayer === 'wind'
        ? (selectedWeather?.windSpeed == null ? null : `${selectedWeather.windSpeed} km/h`)
        : activeLayer === 'pressure'
          ? (selectedWeather?.pressure == null ? null : `${selectedWeather.pressure} hPa`)
          : null;

  return (
    <div className="space-y-6 select-none perspective-[1200px] pb-10">
      
      {/* ========================================================================= */}
      {/* 1. 3D LIQUID HERO GIS CONTROLLER HEADER                                   */}
      {/* ========================================================================= */}
      <div 
        ref={heroCardRef}
        onMouseMove={handleHeroMouseMove}
        onMouseLeave={handleHeroMouseLeave}
        className="liquid-sidebar rounded-3xl p-6 sm:p-7 relative overflow-hidden shadow-2xl transition-transform duration-300 ease-out transform-gpu group"
        style={{
          transform: `rotateX(${heroTilt.x}deg) rotateY(${heroTilt.y}deg)`,
          transformStyle: 'preserve-3d'
        }}
      >
        {/* Specular Liquid Glare Overlay */}
        <div 
          className="absolute inset-0 pointer-events-none z-30 opacity-70 transition-opacity duration-300"
          style={{
            background: `radial-gradient(circle at ${heroTilt.glareX}% ${heroTilt.glareY}%, rgba(255, 255, 255, 0.18) 0%, rgba(6, 182, 212, 0.08) 35%, transparent 70%)`
          }}
        />

        {/* Ambient Morphing Liquid Blobs */}
        <div className="absolute top-0 right-10 w-96 h-96 bg-gradient-to-br from-cyan-500/20 via-sky-600/15 to-blue-600/20 rounded-full blur-3xl animate-liquid-1 pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-80 h-80 bg-gradient-to-tr from-amber-500/15 to-rose-600/15 rounded-full blur-3xl animate-liquid-2 pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2.5">
            <div className="flex items-center space-x-2.5">
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-xs font-bold backdrop-blur-md shadow-sm">
                <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                <span>GIS Early Warning & Hazard Radar Grid</span>
              </div>
              <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-md">
                GeoJSON 1.0 Live
              </span>
            </div>

            <div>
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight drop-shadow-md">
                Interactive Geospatial Disaster Radar: <span className="text-cyan-400">{selectedCity}</span>
              </h1>
              <p className="text-xs text-slate-300/90 font-medium mt-1">
                Click anywhere on the map to evaluate Point-in-Polygon containment, cyclone buffers, flood levels, and IMD safety advisories.
              </p>
            </div>
          </div>

          {/* Quick Focus Station Chips */}
          <div className="flex flex-col sm:items-end space-y-2">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Quick Search Hubs · select a match</span>
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 max-w-md scrollbar-none">
              {['Mumbai', 'New Delhi', 'Kolkata', 'Chennai', 'Bengaluru', 'Hyderabad'].map((city) => (
                <button
                  key={city}
                  onClick={() => handleJumpToCity(city)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 flex-shrink-0 ${
                    selectedCity === city
                      ? 'bg-cyan-500 text-white shadow-md shadow-cyan-500/30 border border-cyan-300'
                      : 'bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-white/10 hover:border-cyan-400/40'
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  <span>{city}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Layer Selector Chips Bar */}
        <div className="mt-5 pt-4 border-t border-white/10 flex items-center space-x-2 overflow-x-auto scrollbar-none relative z-10">
          <span className="text-xs font-bold text-slate-300 flex items-center space-x-1 flex-shrink-0 mr-1">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            <span>Active Layer:</span>
          </span>
          {layersList.map((layer) => {
            const Icon = layer.icon;
            const isActive = activeLayer === layer.id;

            return (
              <button
                key={layer.id}
                onClick={() => setActiveLayer(layer.id)}
                className={`flex items-center space-x-2 px-3.5 py-2 rounded-2xl text-xs font-bold transition flex-shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-lg shadow-cyan-500/30 border border-cyan-300/40 scale-105'
                    : 'bg-slate-900/90 text-slate-300 hover:text-white border border-white/10 hover:border-cyan-400/40'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : layer.color}`} />
                <span className="whitespace-nowrap">{layer.label}</span>
                <span className={`text-[9px] px-1.5 py-0.2 rounded-md font-black ${
                  isActive ? 'bg-white/20 text-white' : 'bg-white/10 text-cyan-300'
                }`}>
                  {layer.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. 3D GLASSPHENE GIS MAP CONTAINER                                        */}
      {/* ========================================================================= */}
      <div ref={mapFrameRef} className="relative liquid-sidebar rounded-3xl border-2 border-cyan-500/30 h-[660px] overflow-hidden shadow-2xl group">
        
        {/* Live Leaflet Map */}
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          zoomControl={false}
          scrollWheelZoom={true}
          worldCopyJump={true}
          style={{ width: '100%', height: '100%', borderRadius: '1.5rem' }}
        >
          <MapViewUpdater center={mapCenter} zoom={mapZoom} />
          <MapResizeHandler />
          <MapZoomControls />

          {/* OpenStreetMap standard tiles; observe https://operations.osmfoundation.org/policies/tiles/ */}
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
            eventHandlers={{ tileerror: () => setBasemapError(true) }}
          />

          {/* Click Handler Hook */}
          <MapClickHandler onMapClick={handleMapClick} />

          {/* GeoJSON Disaster Hazard Polygons Layer */}
          {activeLayer === 'hazards' && geoJsonData && (
            <GeoJSON
              key={JSON.stringify(geoJsonData)}
              data={geoJsonData}
              style={getGeoJsonStyle}
              onEachFeature={onEachGeoJsonFeature}
            />
          )}

          {/* Only the selected location is shown; its coordinates and weather must match. */}
          {selectedCoordinatesValid && (
            <Marker
              key={`${selectedLocation.id || selectedLocation.name}-${selectedCoordinates.latitude}-${selectedCoordinates.longitude}`}
              position={[selectedCoordinates.latitude, selectedCoordinates.longitude]}
              icon={createCustomIcon(
                selectedLocation.name || selectedCity,
                selectedWeather?.temp == null ? 'Weather unavailable' : formatTemp(selectedWeather.temp),
                selectedWeather?.condition || 'Weather unavailable',
                selectedWeather?.weatherCode,
                true
              )}
            >
              <Popup>
                <div className="p-1 space-y-2 text-xs text-slate-100 min-w-[200px]">
                  <div className="flex items-center justify-between border-b border-slate-700 pb-1">
                    <span className="font-extrabold text-cyan-300 text-sm">{selectedLocation.name || selectedCity}</span>
                    <span className="text-[10px] text-slate-400 font-semibold">{[selectedLocation.admin1, selectedLocation.country].filter(Boolean).join(', ')}</span>
                  </div>
                  {selectedWeather ? (
                    <>
                      <p className="text-slate-200">Temperature: <strong className="text-white">{formatTemp(selectedWeather.temp)}</strong> · feels like {formatTemp(selectedWeather.feelsLike)}</p>
                      <p className="text-slate-200">Condition: <strong className="text-cyan-400">{selectedWeather.condition || weatherCodeToText(selectedWeather.weatherCode)}</strong></p>
                      <p className="text-slate-200">Humidity: <strong className="text-white">{selectedWeather.humidity ?? '—'}%</strong> · Wind: <strong className="text-white">{selectedWeather.windSpeed ?? '—'} km/h</strong></p>
                      <p className="text-slate-200">Rain chance: <strong className="text-white">{selectedWeather.hourly?.[0]?.pop == null ? '—' : `${selectedWeather.hourly[0].pop}%`}</strong></p>
                      <p className="text-slate-400">Forecast valid: {selectedWeather.observedAt || '—'} ({selectedWeather.timezone || 'location time'})</p>
                      <p className="text-slate-400">Retrieved: {selectedWeather.retrievedAt ? new Date(selectedWeather.retrievedAt).toLocaleString() : '—'}</p>
                      <p className="text-[10px] text-slate-400">Source: {selectedWeather.source || 'Open-Meteo Forecast API'}</p>
                    </>
                  ) : (
                    <p className="text-amber-300">{weatherLoading ? 'Loading forecast for this location…' : 'Weather unavailable for this location.'}</p>
                  )}
                  <button
                    onClick={() => {
                      setActiveScreen('chat');
                    }}
                    className="w-full mt-2 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white text-xs font-bold shadow-md hover:brightness-110 transition"
                  >
                    Query WeatherGPT AI
                  </button>
                </div>
              </Popup>
            </Marker>
          )}
        </MapContainer>

        <div className="absolute left-4 top-4 z-[1100] w-[min(22rem,calc(100%-5rem))]">
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 px-3 shadow-xl backdrop-blur-md">
            {searching ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-emerald-700" /> : <Search className="h-4 w-4 shrink-0 text-emerald-800" />}
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search any city, region, or country"
              aria-label="Search any location worldwide"
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-500"
            />
            <button type="button" onClick={locateCurrentPosition} title="Use my current location" aria-label="Use my current location" className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50">
              <LocateFixed className="h-4 w-4" />
            </button>
          </div>
          {(searchResults.length > 0 || searchError || (searchQuery.trim().length >= 2 && !searching)) && (
            <div className="mt-1 max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
              {searchResults.map((result) => (
                <button
                  type="button"
                  key={`${result.id || 'location'}-${result.latitude}-${result.longitude}`}
                  onClick={() => selectLocation(result)}
                  className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-emerald-50"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-800">{result.name}</span>
                    <span className="block truncate text-[11px] text-slate-500">{[result.admin1, result.admin2, result.country].filter(Boolean).join(', ') || result.countryCode}</span>
                    <span className="block text-[10px] text-slate-400">{result.latitude}, {result.longitude}{result.timezone ? ` · ${result.timezone}` : ''}</span>
                  </span>
                </button>
              ))}
              {searchError && <p className="px-3 py-3 text-xs text-red-700">{searchError}</p>}
              {!searching && !searchError && searchResults.length === 0 && <p className="px-3 py-3 text-xs text-slate-500">No matching places found.</p>}
            </div>
          )}
          {(locationError || (weatherError && selectedCoordinatesValid && !selectedWeather)) && (
            <div className="mt-2 rounded-xl border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-lg">
              {locationError || `Forecast unavailable: ${weatherError}`}
            </div>
          )}
          {basemapError && (
            <div className="mt-2 rounded-xl border border-red-300 bg-red-50/95 px-3 py-2 text-xs text-red-800 shadow-lg">
              Some OpenStreetMap tiles could not load. Check network access; tiles are provided by OpenStreetMap.
            </div>
          )}
        </div>

        <div className="absolute right-4 top-4 z-[1100] flex flex-col gap-2">
          <button type="button" onClick={resetMapView} title="Reset map view" aria-label="Reset map view" className="rounded-xl border border-slate-200 bg-white/95 p-2.5 text-slate-700 shadow-xl hover:bg-white">
            <RotateCcw className="h-4 w-4" />
          </button>
          <button type="button" onClick={toggleFullscreen} title="Toggle fullscreen" aria-label="Toggle fullscreen" className="rounded-xl border border-slate-200 bg-white/95 p-2.5 text-slate-700 shadow-xl hover:bg-white">
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>

        {activeLayer !== 'hazards' && (
          <div className="absolute bottom-5 right-5 z-[1000] max-w-xs rounded-2xl border border-slate-200 bg-white/95 p-4 text-slate-800 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2 text-xs font-bold">
              <CloudSun className="h-4 w-4 text-emerald-700" />
              <span>{layersList.find((layer) => layer.id === activeLayer)?.label}</span>
            </div>
            <div className="mt-1 text-xl font-black">{selectedCoordinatesValid ? (activeWeatherValue ?? (weatherLoading ? 'Loading…' : 'Unavailable')) : 'Select a location'}</div>
            <p className="mt-1 text-[10px] text-slate-500">Open-Meteo forecast for the selected coordinate only; this is not a gridded weather raster.</p>
          </div>
        )}

        {/* 3D Floating GIS Legend HUD (Bottom-Left) */}
        {activeLayer === 'hazards' && <div className="absolute bottom-6 left-6 z-[1000] p-4 rounded-3xl bg-slate-950/90 border border-white/15 text-xs space-y-2.5 max-w-xs shadow-2xl backdrop-blur-2xl">
          <div className="flex items-center space-x-2 font-bold text-white">
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>GIS Hazard Severity Legend</span>
          </div>

          <div className="space-y-2 text-[11px] text-slate-300 pt-0.5">
            <div className="flex items-center space-x-2.5">
              <span className="w-3 h-3 rounded-full bg-red-500 shadow-md shadow-red-500/50 border border-white/40 animate-pulse"></span>
              <span className="font-bold text-red-400">Red Alert Cyclone & Flood Inundation</span>
            </div>
            <div className="flex items-center space-x-2.5">
              <span className="w-3 h-3 rounded-full bg-orange-500 shadow-md shadow-orange-500/50 border border-white/40"></span>
              <span className="font-bold text-orange-400">Orange Alert Severe Convective Squall</span>
            </div>
            <div className="flex items-center space-x-2.5">
              <span className="w-3 h-3 rounded-full bg-yellow-400 shadow-md shadow-yellow-400/50 border border-white/40"></span>
              <span className="font-bold text-yellow-300">Yellow Alert Heatwave Warning</span>
            </div>
          </div>
        </div>}

        {/* 3D Coordinate Hazard Inspector Slide-Over Drawer (Right Side) */}
        {clickedCoords && (
          <div className="absolute top-4 right-4 bottom-4 w-80 sm:w-96 z-[1000] p-6 rounded-3xl bg-slate-950/95 border-2 border-cyan-400/50 shadow-[0_15px_50px_rgba(0,0,0,0.8)] backdrop-blur-3xl flex flex-col justify-between overflow-y-auto animate-fade-in">
            <div className="space-y-4">
              
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center space-x-2 text-cyan-300 font-extrabold text-xs">
                  <Activity className="w-4 h-4 text-cyan-400 animate-pulse" />
                  <span>Point-in-Polygon Hazard Inspector</span>
                </div>
                <button
                  onClick={() => setClickedCoords(null)}
                  className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white border border-white/10 transition"
                  title="Close Inspector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Coordinates Coordinate Badge */}
              <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-white/10 flex items-center justify-between text-xs">
                <span className="text-slate-400 flex items-center gap-1.5 font-medium">
                  <Crosshair className="w-4 h-4 text-cyan-400" /> Target Coordinate:
                </span>
                <span className="font-black text-white">
                  {Math.abs(clickedCoords.lat)}°{clickedCoords.lat >= 0 ? 'N' : 'S'}, {Math.abs(clickedCoords.lon)}°{clickedCoords.lon >= 0 ? 'E' : 'W'}
                </span>
              </div>

              {/* Loader or Content */}
              {inspectorLoading ? (
                <div className="p-10 text-center text-xs text-slate-300 space-y-3">
                  <div className="w-8 h-8 border-3 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto shadow-lg shadow-cyan-500/30" />
                  <p className="font-semibold">Evaluating Point-in-Polygon containment & IMD warning thresholds...</p>
                </div>
              ) : inspectorData ? (
                <div className="space-y-4">
                  {/* Severity Card */}
                  <div className={`p-4 rounded-2xl border ${
                    inspectorData.hazardEvaluation?.colorCode === 'RED'
                      ? 'bg-red-950/50 border-red-500/70 text-red-200 shadow-lg shadow-red-950/50'
                      : inspectorData.hazardEvaluation?.colorCode === 'ORANGE'
                      ? 'bg-orange-950/50 border-orange-500/70 text-orange-200 shadow-lg shadow-orange-950/50'
                      : 'bg-emerald-950/50 border-emerald-500/70 text-emerald-200 shadow-lg shadow-emerald-950/50'
                  }`}>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] uppercase font-black tracking-wider">IMD Hazard Classification</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-slate-950/90 border border-white/20">
                        {inspectorData.hazardEvaluation?.rating || 'NORMAL'}
                      </span>
                    </div>
                    <p className="font-black text-white text-base">
                      {inspectorData.hazardEvaluation?.primaryRisk || 'Standard Ambient Conditions'}
                    </p>
                  </div>

                  {/* Weather Telemetry at Point */}
                  {inspectorData.weatherObservation && (
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="p-3 rounded-2xl bg-slate-900/90 border border-white/10">
                        <p className="text-[10px] text-slate-400 font-semibold">Point Wind Vector</p>
                        <p className="font-black text-white text-sm mt-0.5">{inspectorData.weatherObservation.windSpeed} km/h</p>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-900/90 border border-white/10">
                        <p className="text-[10px] text-slate-400 font-semibold">Precipitation Rate</p>
                        <p className="font-black text-sky-400 text-sm mt-0.5">{inspectorData.weatherObservation.rainfall} mm/h</p>
                      </div>
                    </div>
                  )}

                  {/* Advisories */}
                  {inspectorData.hazardEvaluation?.advisories && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-cyan-400" /> Actionable Safety Advisories:
                      </p>
                      <div className="space-y-2 text-xs text-slate-200">
                        {inspectorData.hazardEvaluation.advisories.map((adv, idx) => (
                          <div key={idx} className="flex items-start space-x-2.5 p-2.5 rounded-2xl bg-slate-900/80 border border-white/10">
                            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 flex-shrink-0 shadow-sm shadow-cyan-400" />
                            <p className="leading-relaxed font-medium">{adv}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Bottom AI Query Button */}
            <button
              onClick={() => setActiveScreen('chat')}
              className="w-full mt-4 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white font-black text-xs shadow-lg shadow-cyan-500/30 hover:brightness-110 transition active:scale-95 cursor-pointer"
            >
              Ask AI Crop Advisory for Point
            </button>
          </div>
        )}
      </div>

      <p className="px-2 text-[11px] leading-relaxed text-slate-500">
        Forecast data: <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (model-based forecast, not street-level sensor observations). Location data: GeoNames via Open-Meteo Geocoding. Map data: © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Weather values shown on the map are for the selected coordinate only.
      </p>

    </div>
  );
};

export default WeatherMapPage;
