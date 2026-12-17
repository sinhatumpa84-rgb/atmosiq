import React, { useState } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import Navbar from './components/layout/Navbar';
import Sidebar from './components/layout/Sidebar';
import EmergencyBanner from './components/layout/EmergencyBanner';
import FloatingAIChatButton from './components/layout/FloatingAIChatButton';

// Pages
import AuthPage from './pages/AuthPage';
import ChatPage from './pages/ChatPage';
import CurrentWeatherPage from './pages/CurrentWeatherPage';
import ForecastPage from './pages/ForecastPage';
import WeatherMapPage from './pages/WeatherMapPage';
import AlertsPage from './pages/AlertsPage';
import AnalyticsPage from './pages/AnalyticsPage';
import SettingsPage from './pages/SettingsPage';

// Protected Dashboard Layout with React Router Outlet
const DashboardLayout = () => {
  const { user } = useApp();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // If unauthenticated, redirect to /login
  if (!user || !user.isLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f7f2] text-[#1e2a24] relative selection:bg-[#2f6652] selection:text-white atmosiq-shell">
      <EmergencyBanner />

      <Navbar
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
      />

      <div className="flex-1 flex items-start max-w-[1600px] w-full mx-auto p-3 sm:p-4 lg:p-6 gap-5">
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        <main className="flex-1 min-w-0">
          <Outlet />
        </main>
      </div>

      <FloatingAIChatButton />
    </div>
  );
};

// Auth Guard Route for /login
const AuthRoute = () => {
  const { user } = useApp();
  if (user && user.isLoggedIn) {
    return <Navigate to="/current" replace />;
  }
  return <AuthPage />;
};

export default function App() {
  return (
    <AppProvider>
      <Routes>
        <Route path="/login" element={<AuthRoute />} />
        <Route element={<DashboardLayout />}>
          <Route path="/" element={<Navigate to="/current" replace />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/current" element={<CurrentWeatherPage />} />
          <Route path="/forecast" element={<ForecastPage />} />
          <Route path="/map" element={<WeatherMapPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/warnings" element={<AlertsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/analysis" element={<AnalyticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppProvider>
  );
}
