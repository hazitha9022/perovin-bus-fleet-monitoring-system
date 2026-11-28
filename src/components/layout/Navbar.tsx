import React from 'react';
import { motion } from 'framer-motion';
import {
  MapPin,
  Bus as BusIcon,
  BarChart3,
  Settings,
  Bell,
  Radio,
  ChevronDown,
  Sun,
  Moon,
  Cpu,
  Search,
} from 'lucide-react';
import { useBusStore } from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';
import { TRANSLATIONS } from '../../i18n/translations';
import type { MainMenuTab } from '../../types/bustrack';

export const Navbar: React.FC = () => {
  const {
    activeMenuTab,
    alerts,
    selectedBusId,
    buses,
    lang,
    theme,
    socketConnected,
    showLeftPanel,
    setActiveMenuTab,
    setShowAlertsDrawer,
    toggleLeftPanel,
    setShowLeftPanel,
    setShowCommandPalette,
    openShareModal,
    toggleTheme,
  } = useBusStore();

  const t = TRANSLATIONS[lang];
  const systemMode = useHardwareStore((s) => s.systemMode);
  const unreadAlerts = alerts.filter((a) => !a.acknowledged).length;

  const handleMenuClick = (tabId: MainMenuTab) => {
    if (tabId === 'map') {
      if (activeMenuTab === 'map') {
        toggleLeftPanel();
      } else {
        setActiveMenuTab('map');
        setShowLeftPanel(true);
      }
    } else {
      setActiveMenuTab(tabId);
    }
  };

  const topPills: {
    id: MainMenuTab;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'map', label: t.menu.liveTracking, icon: Radio },
    { id: 'fleet', label: t.menu.fleet, icon: BusIcon },
    { id: 'hardware', label: 'Hardware & CCTV', icon: Cpu },
    { id: 'analytics', label: t.menu.reports, icon: BarChart3 },
    { id: 'manage', label: t.menu.manage, icon: Settings },
  ];

  const dockItems: {
    id: MainMenuTab;
    title: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    {
      id: 'map',
      title: `${t.menu.liveTracking} (${showLeftPanel ? 'Hide' : 'Show'} Panel)`,
      icon: MapPin,
    },
    { id: 'fleet', title: t.menu.fleet, icon: BusIcon },
    { id: 'hardware', title: 'Hardware & Live 4-CH CCTV', icon: Cpu },
    { id: 'analytics', title: t.menu.reports, icon: BarChart3 },
    { id: 'manage', title: t.menu.manage, icon: Settings },
  ];

  return (
    <>
      {/* Top Airy Spatial Glassmorphic Header Bar */}
      <header className="fixed top-0 inset-x-0 h-[68px] z-[460] bg-white/68 dark:bg-[#050b17]/82 backdrop-blur-2xl border-b border-white/85 dark:border-white/12 shadow-[0_4px_24px_rgba(15,23,42,0.05)] px-5 flex items-center justify-between select-none transition-colors duration-300">
        {/* Top-Left Brand Header */}
        <div
          onClick={() => handleMenuClick('map')}
          className="flex items-center gap-3 cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-xl bg-white/95 dark:bg-white p-1 shadow-sm border border-slate-200/70 flex items-center justify-center group-hover:scale-105 transition-transform">
            <img
              src="/ashok-leyland-logo.png"
              alt="Ashok Leyland Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display font-extrabold text-[16.5px] md:text-[17.5px] text-slate-900 dark:text-white tracking-tight leading-tight">
                Lanka Ashok Leyland
              </h1>
              <span
                title={
                  socketConnected
                    ? 'Real-time Socket.IO stream connected'
                    : 'Local 60 FPS simulation active'
                }
                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-display font-extrabold tracking-wide"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                LIVE
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t.menu.subtitle}
            </p>
          </div>
        </div>

        {/* Top-Center Floating Glassmorphic Pill Navigation Bar with Spring Sliding Indicator */}
        <div
          role="tablist"
          aria-label="Primary sections"
          className="hidden lg:flex items-center gap-1 lal-glass-panel p-1.5 rounded-full"
        >
          {topPills.map((pill) => {
            const Icon = pill.icon;
            const active = activeMenuTab === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleMenuClick(pill.id)}
                className={`relative px-4 py-2 rounded-full text-xs font-display font-bold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="lal-top-nav-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#ef4444] via-[#dc2626] to-[#e11d48] shadow-[0_6px_18px_rgba(239,68,68,0.42)]"
                  />
                )}
                <Icon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">{pill.label}</span>
              </button>
            );
          })}
        </div>

        {/* Top-Right Glassmorphic Action Cluster */}
        <div className="flex items-center gap-2">
          {/* Ctrl+K Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            title="Global Fleet Search & Commands (Ctrl+K)"
            aria-label="Open Command Palette"
            className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full lal-glass-panel text-xs font-display font-bold text-slate-600 dark:text-slate-200 hover:scale-[1.03] transition-transform"
          >
            <Search className="w-3.5 h-3.5 text-red-500" />
            <span className="hidden xl:inline text-[11px]">Search</span>
            <kbd className="px-1.5 py-0.5 rounded-md bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-white/10 text-[10px] font-mono text-slate-500 dark:text-slate-400">
              ⌘K
            </kbd>
          </button>

          {/* Demo vs Real Hardware Mode Indicator */}
          <button
            type="button"
            onClick={() => setActiveMenuTab('hardware')}
            title={
              systemMode === 'real_hardware'
                ? 'REAL HARDWARE MODE — Click for Hardware & 4-CH CCTV Console'
                : 'DEMO MODE (Simulated Data) — Click to configure Real Hardware'
            }
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10.5px] font-display font-extrabold border backdrop-blur-xl shadow-sm hover:scale-[1.03] transition-transform ${
              systemMode === 'real_hardware'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                systemMode === 'real_hardware'
                  ? 'bg-emerald-500 animate-pulse'
                  : 'bg-amber-500'
              }`}
            />
            <span>{systemMode === 'real_hardware' ? 'REAL HW' : 'DEMO'}</span>
          </button>

          {/* Dark / Light Mode Toggle Button */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle Dark / Light Mode"
            title={
              theme === 'dark'
                ? 'Switch to Light Mode (Spatial Glass)'
                : 'Switch to Dark Mode (Spatial Glass)'
            }
            className="w-10 h-10 rounded-full lal-glass-panel flex items-center justify-center text-slate-700 dark:text-slate-200 hover:scale-105 transition-transform"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>

          {/* Notification Bell Pill with Count Badge */}
          <button
            type="button"
            onClick={() => setShowAlertsDrawer(true)}
            aria-label="Open alerts"
            title="CAN-Bus Fuel Theft, 10,000 km Service & Overspeed Alerts"
            className="relative w-10 h-10 rounded-full lal-glass-panel flex items-center justify-center text-slate-700 dark:text-slate-200 hover:scale-105 transition-transform"
          >
            <Bell className="w-4 h-4" />
            {unreadAlerts > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-mono font-black flex items-center justify-center ring-2 ring-white dark:ring-[#0b1324] shadow-sm">
                {unreadAlerts > 9 ? '9+' : unreadAlerts}
              </span>
            )}
          </button>

          {/* Company Tenant Profile Pill */}
          <button
            type="button"
            onClick={() =>
              openShareModal(selectedBusId || buses[0]?.id || 'lal-bus-101')
            }
            aria-label="Company profile: Lanka Ashok Leyland"
            title="Lanka Ashok Leyland PLC — Corporate Portal"
            className="pl-1.5 pr-3 py-1 rounded-full lal-glass-panel flex items-center gap-2 text-slate-800 dark:text-slate-100 hover:scale-[1.03] transition-transform"
          >
            <div className="w-7 h-7 rounded-full bg-white flex items-center justify-center p-0.5 shadow-sm shrink-0">
              <img
                src="/ashok-leyland-logo.png"
                alt="Ashok Leyland"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="hidden sm:inline text-xs font-display font-extrabold tracking-tight">
              Ashok Leyland
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          </button>
        </div>
      </header>

      {/* Left Vertical 5-Icon Spatial Glassmorphic Dock */}
      <nav
        aria-label="Main navigation"
        className="fixed left-4 top-[82px] bottom-[98px] w-14 rounded-[28px] lal-glass-panel z-[460] flex flex-col items-center py-3.5 gap-3.5 select-none transition-colors duration-300"
      >
        {dockItems.map((item) => {
          const Icon = item.icon;
          const active = activeMenuTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleMenuClick(item.id)}
              title={item.title}
              aria-label={item.title}
              aria-expanded={
                item.id === 'map' ? active && showLeftPanel : undefined
              }
              className={`relative w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${
                active
                  ? 'text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-white/10'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="lal-left-dock-active-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-2xl bg-gradient-to-b from-[#ef4444] to-[#dc2626] shadow-[0_6px_16px_rgba(239,68,68,0.45)]"
                />
              )}
              <Icon className="w-5 h-5 relative z-10" />
            </button>
          );
        })}
      </nav>
    </>
  );
};
