import React from 'react';
import { useApp } from '../../context/AppContext';
import { AlertTriangle, BarChart3, Bot, CalendarDays, LogOut, Map, Settings, SunMedium, X } from 'lucide-react';

const Sidebar = ({ isOpen, onClose }) => {
  const { activeScreen, setActiveScreen, user, logoutUser, activeAlertsList } = useApp();
  const items = [
    { id: 'current', label: 'Overview', icon: SunMedium },
    { id: 'forecast', label: 'Forecast', icon: CalendarDays },
    { id: 'map', label: 'Weather map', icon: Map },
    { id: 'alerts', label: 'Warnings', icon: AlertTriangle, badge: activeAlertsList?.length || null },
    { id: 'analytics', label: 'Analysis', icon: BarChart3 },
    { id: 'chat', label: 'Ask AtmosIQ', icon: Bot },
  ];

  return (
    <>
      {isOpen && <div onClick={onClose} className="fixed inset-0 z-40 bg-[#1e2a24]/20 backdrop-blur-sm lg:hidden" />}
      <aside className={`fixed bottom-0 left-0 top-0 z-50 flex h-full w-[280px] flex-col border-r border-[#dde4dc] bg-[#fbfcf8] p-4 transition-transform duration-300 lg:sticky lg:top-[5rem] lg:z-30 lg:h-[calc(100vh-6.5rem)] lg:rounded-2xl lg:border ${isOpen ? 'translate-x-0' : '-translate-x-full lg:w-0 lg:translate-x-0 lg:overflow-hidden lg:border-0 lg:p-0'}`}>
        <div className="mb-5 flex items-center justify-between px-1">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#839087]">Workspace</p>
            <p className="mt-0.5 text-sm font-bold text-[#26352d]">Weather intelligence</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-[#718078] lg:hidden" aria-label="Close menu"><X className="h-4 w-4" /></button>
        </div>

        <nav className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button key={item.id} type="button" onClick={() => setActiveScreen(item.id)} className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm transition ${active ? 'bg-[#e8eee7] font-bold text-[#315c4a]' : 'font-medium text-[#69766f] hover:bg-[#f1f4ef] hover:text-[#26352d]'}`}>
                <span className="flex items-center gap-2.5"><Icon className="h-[17px] w-[17px]" />{item.label}</span>
                {item.badge ? <span className="rounded-full bg-[#b54d43] px-2 py-0.5 text-[10px] font-bold text-white">{item.badge}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 border-t border-[#e7ebe4] pt-4">
          <button type="button" onClick={() => setActiveScreen('settings')} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-[#69766f] hover:bg-[#f1f4ef]"><Settings className="h-[17px] w-[17px]" />Settings</button>
          {user?.isLoggedIn ? (
            <button type="button" onClick={logoutUser} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#a44e46] hover:bg-[#f8efec]"><LogOut className="h-[17px] w-[17px]" />Sign out</button>
          ) : (
            <button type="button" onClick={() => setActiveScreen('auth')} className="w-full rounded-xl bg-[#315c4a] px-3 py-2.5 text-sm font-bold text-white">Sign in</button>
          )}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
