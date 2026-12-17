import React, { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { Bell, ChevronDown, CloudSun, Globe2, LogOut, Menu, Settings, Thermometer, User, Wind, Droplets, Search, MapPin, LoaderCircle } from 'lucide-react';

const Navbar = ({ onToggleSidebar, isSidebarOpen }) => {
  const {
    selectedCity, weatherData, formatTemp, tempUnit, setTempUnit,
    language, setLanguage, SUPPORTED_LANGUAGES, user, logoutUser,
    activeAlertsList, setActiveScreen, setSelectedCity, searchLocations
  } = useApp();
  const [languageOpen, setLanguageOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState([]);
  const [locationSearching, setLocationSearching] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState('');
  const languageRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    const closeMenus = (event) => {
      if (!languageRef.current?.contains(event.target)) setLanguageOpen(false);
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', closeMenus);
    return () => document.removeEventListener('mousedown', closeMenus);
  }, []);

  useEffect(() => {
    setLocationResults([]);
    if (!locationOpen || locationQuery.trim().length < 2) {
      setLocationResults([]);
      setLocationSearching(false);
      setLocationSearchError('');
      return;
    }
    const controller = new AbortController();
    setLocationSearching(true);
    setLocationSearchError('');
    const timer = setTimeout(async () => {
      try {
        const results = await searchLocations(locationQuery, { signal: controller.signal });
        if (!controller.signal.aborted) setLocationResults(results);
      } catch (error) {
        if (!controller.signal.aborted) {
          setLocationResults([]);
          setLocationSearchError('Location search failed. Check your connection and try again.');
        }
      } finally {
        if (!controller.signal.aborted) setLocationSearching(false);
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [locationQuery, locationOpen, searchLocations]);

  return (
    <header className="sticky top-0 z-40 border-b border-[#dde4dc] bg-[#fbfcf8]/95 px-3 py-2.5 backdrop-blur-xl sm:px-5">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={isSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#dfe6de] bg-white text-[#315c4a] shadow-sm"
          >
            <Menu className="h-5 w-5" />
          </button>

          <NavLink to="/current" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#315c4a] text-white shadow-sm">
              <CloudSun className="h-5 w-5" />
            </div>
            <div>
              <div className="font-[Manrope] text-[17px] font-bold leading-tight text-[#1e2a24]">AtmosIQ</div>
              <div className="hidden text-[9px] font-semibold tracking-wide text-[#718078] sm:block">WEATHER INTELLIGENCE</div>
            </div>
          </NavLink>
        </div>

        {weatherData && (
          <button onClick={() => setActiveScreen('current')} className="hidden items-center gap-3 rounded-xl border border-[#dde5dc] bg-white px-3.5 py-2 text-xs shadow-sm md:flex">
            <span className="flex items-center gap-1.5 font-semibold text-[#2d3a33]"><span className="h-1.5 w-1.5 rounded-full bg-[#57946f]" />{selectedCity}</span>
            <span className="h-4 w-px bg-[#e2e7df]" />
            <span className="flex items-center gap-1 font-bold text-[#315c4a]"><Thermometer className="h-3.5 w-3.5" />{formatTemp(weatherData.temp)}</span>
            <span className="flex items-center gap-1 text-[#647268]"><Droplets className="h-3.5 w-3.5" />{weatherData.humidity ?? '--'}%</span>
            <span className="flex items-center gap-1 text-[#647268]"><Wind className="h-3.5 w-3.5" />{weatherData.windSpeed ?? '--'} km/h</span>
          </button>
        )}

        <div className="flex items-center gap-2">
          <div className="relative" ref={languageRef}>
            <button type="button" onClick={() => setLanguageOpen(!languageOpen)} className="flex h-9 items-center gap-1.5 rounded-xl border border-[#dde4dc] bg-white px-2.5 text-xs font-semibold text-[#536158]">
              <Globe2 className="h-4 w-4" /><span className="hidden sm:inline">{language}</span><ChevronDown className="h-3 w-3" />
            </button>
            {languageOpen && (
              <div className="absolute right-0 mt-2 w-52 rounded-xl border border-[#dde4dc] bg-white p-1.5 shadow-xl">
                {SUPPORTED_LANGUAGES.map((item) => (
                  <button key={item.code} type="button" onClick={() => { setLanguage(item.name); setLanguageOpen(false); }} className={`w-full rounded-lg px-3 py-2 text-left text-xs ${language === item.name ? 'bg-[#edf3ec] font-bold text-[#315c4a]' : 'text-[#536158] hover:bg-[#f5f7f2]'}`}>
                    {item.name} <span className="text-[10px] text-[#8a968f]">{item.native}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex rounded-xl border border-[#dde4dc] bg-white p-0.5">
            {['C', 'F'].map((unit) => (
              <button key={unit} type="button" onClick={() => setTempUnit(unit)} className={`rounded-lg px-2 py-1 text-xs font-bold ${tempUnit === unit ? 'bg-[#315c4a] text-white' : 'text-[#7b877f]'}`}>°{unit}</button>
            ))}
          </div>

          <button type="button" onClick={() => setActiveScreen('alerts')} className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#dde4dc] bg-white text-[#536158]" aria-label="Weather alerts">
            <Bell className="h-4 w-4" />
            {activeAlertsList?.length > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#b54d43] px-1 text-[9px] font-bold leading-4 text-white">{activeAlertsList.length}</span>}
          </button>

          <div className="relative" ref={profileRef}>
            <button type="button" onClick={() => setProfileOpen(!profileOpen)} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e8eee7] text-[#315c4a]">
              <User className="h-4 w-4" />
            </button>
            {profileOpen && (
              <div className="absolute right-0 mt-2 w-44 rounded-xl border border-[#dde4dc] bg-white p-1.5 shadow-xl">
                <button type="button" onClick={() => setActiveScreen('settings')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#536158] hover:bg-[#f5f7f2]"><Settings className="h-3.5 w-3.5" />Settings</button>
                <button type="button" onClick={logoutUser} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#a44e46] hover:bg-[#f8efec]"><LogOut className="h-3.5 w-3.5" />Sign out</button>
              </div>
            )}
          </div>
        </div>

        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => setLocationOpen(!locationOpen)}
            className="flex h-9 min-w-44 items-center gap-2 rounded-xl border border-[#dde4dc] bg-white px-3 text-xs font-semibold text-[#536158]"
          >
            <MapPin className="h-4 w-4 text-[#315c4a]" />
            <span className="max-w-32 truncate">{selectedCity || 'Choose location'}</span>
            <ChevronDown className="ml-auto h-3 w-3" />
          </button>
          {locationOpen && (
            <div className="absolute left-0 mt-2 w-80 rounded-2xl border border-[#dde4dc] bg-white p-2 shadow-xl">
              <div className="flex items-center gap-2 rounded-xl border border-[#dde4dc] px-3">
                {locationSearching ? <LoaderCircle className="h-4 w-4 animate-spin text-[#315c4a]" /> : <Search className="h-4 w-4 text-[#718078]" />}
                <input
                  autoFocus
                  value={locationQuery}
                  onChange={(event) => setLocationQuery(event.target.value)}
                  placeholder="Search city or place"
                  className="h-10 w-full bg-transparent text-sm text-[#26352d] outline-none"
                />
              </div>
              <div className="mt-1 max-h-72 overflow-y-auto">
                {locationResults.map((result) => (
                  <button
                    key={`${result.id || 'place'}-${result.latitude}-${result.longitude}`}
                    type="button"
                    onClick={() => {
                      setSelectedCity(result);
                      setLocationOpen(false);
                      setLocationQuery('');
                    }}
                    className="flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left hover:bg-[#f1f5ef]"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#57946f]" />
                    <span>
                      <span className="block text-sm font-bold text-[#26352d]">{result.name}</span>
                      <span className="block text-[11px] text-[#718078]">{[result.admin1, result.admin2, result.country].filter(Boolean).join(', ')}</span>
                    </span>
                  </button>
                ))}
                {locationSearchError && <div className="px-3 py-4 text-xs text-[#a44e46]">{locationSearchError}</div>}
                {locationQuery.trim().length >= 2 && !locationSearching && !locationSearchError && locationResults.length === 0 && (
                  <div className="px-3 py-4 text-xs text-[#718078]">No matching locations found.</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Navbar;
