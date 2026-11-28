import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  SlidersHorizontal,
  Radio,
  ChevronRight,
  Bus as BusIcon,
  Play,
  Pause,
  Power,
  Wrench,
  Calendar,
  X,
  Users,
  HeartPulse,
  CloudRain,
  CloudFog,
  Sun,
  Wind,
} from 'lucide-react';
import {
  useActiveFleetBuses,
  useBusStore,
  useFilteredBuses,
} from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';
import { LiveBusMap } from '../map/LiveBusMap';
import { BusDetailPanel } from '../map/BusDetailPanel';
import { TRANSLATIONS } from '../../i18n/translations';
import { ALL_PROVINCES } from '../../utils/geo';
import type { BusStatus, SriLankaProvince } from '../../types/bustrack';

export const FleetMonitorView: React.FC = () => {
  const {
    selectedBusId,
    searchQuery,
    filterStatus,
    theme,
    lang,
    showLeftPanel,
    weatherCities,
    selectedWeatherCity,
    setShowLeftPanel,
    toggleSelectBus,
    setSearchQuery,
    setFilterStatus,
    setActiveMenuTab,
    setSelectedWeatherCity,
    setMapView,
  } = useBusStore();

  const { systemMode, overview } = useHardwareStore();
  const activeFleet = useActiveFleetBuses();
  const t = TRANSLATIONS[lang];
  const baseVisibleBuses = useFilteredBuses();

  const [provinceFilter, setProvinceFilter] = useState<SriLankaProvince | 'all'>(
    'all'
  );
  const [showProvinceSelect, setShowProvinceSelect] = useState<boolean>(false);
  const [showWeatherPopover, setShowWeatherPopover] = useState<boolean>(false);

  // Live ticking Sri Lanka Standard Time (Asia/Colombo, UTC+5:30)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const slstClock = useMemo(() => {
    const d = new Date(nowMs);
    const timeStr = d.toLocaleTimeString('en-LK', {
      timeZone: 'Asia/Colombo',
      hour12: true,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const dateStr = d.toLocaleDateString('en-GB', {
      timeZone: 'Asia/Colombo',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    return { timeStr, dateStr };
  }, [nowMs]);

  const currentWeather = useMemo(
    () =>
      weatherCities.find((c) => c.city === selectedWeatherCity) ||
      weatherCities[0] || {
        city: 'Colombo',
        lat: 6.9344,
        lng: 79.8528,
        tempC: 29,
        humidityPct: 78,
        windKmh: 18,
        rainMm: 0,
        condition: 'partly_cloudy' as const,
      },
    [weatherCities, selectedWeatherCity]
  );

  const visibleBuses = useMemo(() => {
    if (provinceFilter === 'all') return baseVisibleBuses;
    return baseVisibleBuses.filter((b) => b.province === provinceFilter);
  }, [baseVisibleBuses, provinceFilter]);

  const serviceDueCount = useMemo(
    () =>
      activeFleet.filter(
        (b) => b.serviceStatus === 'overdue' || b.serviceStatus === 'due_soon'
      ).length,
    [activeFleet]
  );

  const displayCounts =
    systemMode === 'real_hardware'
      ? {
          all: overview?.totalRegisteredBuses ?? activeFleet.length,
          moving: activeFleet.filter(
            (b) => b.status === 'moving' || b.status === 'overspeeding'
          ).length,
          idle: activeFleet.filter((b) => b.status === 'idle').length,
          offline: overview?.offlineBuses ?? 0,
          maintenance: overview?.hardwareErrors ?? 0,
        }
      : {
          all: activeFleet.length,
          moving: activeFleet.filter(
            (b) => b.status === 'moving' || b.status === 'overspeeding'
          ).length,
          idle: activeFleet.filter((b) => b.status === 'idle').length,
          offline: activeFleet.filter(
            (b) => b.status === 'offline' || b.status === 'parked'
          ).length,
          maintenance: Math.max(4, serviceDueCount),
        };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#bce0fb] dark:bg-[#050a14] transition-colors duration-300">
      {/* Full-Screen Sri Lanka Map */}
      <LiveBusMap className="w-full h-full" />

      {/* Left Floating Spatial Glass "Live Bus Tracking" Panel with Smooth Spring Transition */}
      <AnimatePresence mode="wait">
        {showLeftPanel ? (
          <motion.aside
            key="left-panel-expanded"
            initial={{ opacity: 0, x: -24, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -24, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            aria-label={t.leftPanel.title}
            className="fixed left-[84px] top-[82px] bottom-[98px] w-[362px] max-w-[calc(100vw-6.5rem)] rounded-[28px] lal-glass-panel p-4 flex flex-col z-[440] select-none"
          >
            {/* Header with Broadcast Icon & Close Button */}
            <div className="flex items-start justify-between gap-2.5 mb-3.5 px-1">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-red-500/12 border border-red-500/20 flex items-center justify-center text-red-500 shrink-0">
                  <Radio className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-[16.5px] font-display font-extrabold text-slate-900 dark:text-white leading-tight">
                    {t.leftPanel.title}
                  </h2>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.leftPanel.subtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLeftPanel(false)}
                aria-label="Hide Live Bus Tracking panel"
                title="Hide Live Bus Tracking panel"
                className="w-8 h-8 rounded-full bg-slate-200/75 dark:bg-slate-800/80 hover:bg-slate-300/80 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input + Province Filter Button */}
            <div className="flex items-center gap-2 mb-2.5">
              <div className="relative flex-1 bg-white/92 dark:bg-[#111c33]/90 rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm focus-within:ring-2 focus-within:ring-red-500/35 transition-all">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="lal-fleet-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.leftPanel.searchPlaceholder}
                  aria-label={t.leftPanel.searchPlaceholder}
                  className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-transparent text-xs font-medium text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowProvinceSelect((v) => !v)}
                aria-label="Toggle Sri Lanka province filter"
                title="Filter by Sri Lanka Province"
                className={`w-10 h-10 rounded-2xl border shadow-sm flex items-center justify-center transition-colors ${
                  provinceFilter !== 'all' || showProvinceSelect
                    ? 'bg-red-600 text-white border-red-500'
                    : 'bg-white/92 dark:bg-[#111c33]/90 border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#1a2947]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>

            {showProvinceSelect && (
              <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setProvinceFilter('all')}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-display font-bold whitespace-nowrap ${
                    provinceFilter === 'all'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                      : 'bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  All Provinces
                </button>
                {ALL_PROVINCES.map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => setProvinceFilter(prov)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-display font-bold whitespace-nowrap ${
                      provinceFilter === prov
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                        : 'bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {prov}
                  </button>
                ))}
              </div>
            )}

            {/* 4 Status Filter Pills */}
            <div className="flex items-center gap-1.5 mb-3 overflow-x-auto no-scrollbar">
              {(
                [
                  {
                    id: 'all',
                    label: `${t.leftPanel.all} (${displayCounts.all})`,
                    dot: null,
                  },
                  {
                    id: 'moving',
                    label: `${t.leftPanel.moving} (${displayCounts.moving})`,
                    dot: 'bg-emerald-500',
                  },
                  {
                    id: 'idle',
                    label: `${t.leftPanel.idle} (${displayCounts.idle})`,
                    dot: 'bg-blue-500',
                  },
                  {
                    id: 'offline',
                    label: `${t.leftPanel.offline} (${displayCounts.offline})`,
                    dot: 'bg-slate-400',
                  },
                ] as { id: BusStatus | 'all'; label: string; dot: string | null }[]
              ).map((tab) => {
                const active = filterStatus === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterStatus(tab.id)}
                    className={`px-2.5 py-1.5 rounded-full text-[10.5px] font-display font-bold flex items-center gap-1 whitespace-nowrap transition-all ${
                      active
                        ? 'bg-gradient-to-r from-[#ef4444] to-[#dc2626] text-white shadow-md shadow-red-500/30'
                        : 'bg-white/90 dark:bg-slate-800/85 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-white/10 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.dot && !active && (
                      <span className={`w-2 h-2 rounded-full ${tab.dot}`} />
                    )}
                    <span className="tabular-nums">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Stacked Bus Cards List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 no-scrollbar">
              {visibleBuses.map((bus) => {
                const isSel = selectedBusId === bus.id;
                const isMoving =
                  bus.status === 'moving' || bus.status === 'overspeeding';
                const routePct = Math.max(
                  4,
                  Math.min(
                    98,
                    Math.round(
                      (bus.direction === 1
                        ? bus.progressAlongRoute
                        : 1 - bus.progressAlongRoute) * 100
                    )
                  )
                );

                return (
                  <div
                    key={bus.id}
                    onClick={() => toggleSelectBus(bus.id, false)}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSel}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleSelectBus(bus.id, false);
                      }
                    }}
                    title={
                      isSel
                        ? `${bus.numberPlate} — Click to deselect`
                        : `${bus.numberPlate} — Click to select`
                    }
                    className={`relative overflow-hidden px-3.5 py-3 rounded-2xl cursor-pointer transition-all border group ${
                      isSel
                        ? 'bg-gradient-to-r from-red-50/95 via-rose-50/90 to-white/95 dark:from-red-600/25 dark:via-red-900/15 dark:to-[#131f38]/90 border-red-500 shadow-md'
                        : 'bg-white/90 dark:bg-[#111c33]/80 hover:bg-white dark:hover:bg-[#172644]/90 border-slate-200/75 dark:border-white/10 shadow-sm hover:-translate-y-[1px]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                            isSel
                              ? 'bg-red-500 text-white shadow-sm shadow-red-500/30'
                              : 'bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-white/10'
                          }`}
                        >
                          <BusIcon className="w-4 h-4" />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md lal-plate-badge font-mono font-black text-[11px] leading-tight">
                              {bus.numberPlate}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate mt-1">
                            {bus.startTown} → {bus.endTown}
                          </div>
                          {bus.seatCapacity && (
                            <div className="flex items-center gap-2.5 text-[10px] text-slate-400 mt-0.5 font-mono tabular-nums">
                              <span className="inline-flex items-center gap-0.5">
                                <Users className="w-3 h-3" />
                                {bus.passengerCount ?? 0}/{bus.seatCapacity}
                              </span>
                              {bus.healthScore !== undefined && (
                                <span
                                  className={`inline-flex items-center gap-0.5 ${
                                    bus.healthScore < 60
                                      ? 'text-rose-500 font-bold'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  <HeartPulse className="w-3 h-3" />
                                  {bus.healthScore}%
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isMoving
                                ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                                : bus.status === 'idle'
                                  ? 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400'
                                  : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isMoving
                                  ? 'bg-emerald-500 animate-pulse'
                                  : bus.status === 'idle'
                                    ? 'bg-blue-500'
                                    : 'bg-slate-400'
                              }`}
                            />
                            {isMoving
                              ? t.leftPanel.moving
                              : bus.status === 'idle'
                                ? t.leftPanel.idle
                                : t.leftPanel.offline}
                          </span>
                          <div className="text-xs font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                            {bus.speedKmh}{' '}
                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              km/h
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </div>

                    {/* Subtle Bottom Route Progress Micro-Bar */}
                    <div className="absolute bottom-0 inset-x-0 h-[2.5px] bg-slate-200/50 dark:bg-white/5">
                      <div
                        className={`h-full transition-all duration-500 ${
                          isSel
                            ? 'bg-red-500'
                            : isMoving
                              ? 'bg-emerald-500/75'
                              : 'bg-slate-400/50'
                        }`}
                        style={{ width: `${routePct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.aside>
        ) : (
          /* Compact Top-Left Spatial Glass Pill */
          <motion.button
            key="left-panel-collapsed"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            type="button"
            onClick={() => setShowLeftPanel(true)}
            aria-label="Open Live Bus Tracking panel"
            title="Click to open Live Bus Tracking panel"
            className="fixed left-[84px] top-[84px] z-[440] px-4 py-3 rounded-[22px] lal-glass-panel flex items-center gap-3.5 text-slate-900 dark:text-white hover:scale-[1.015] transition-transform select-none min-w-[276px] group"
          >
            <div className="w-9 h-9 rounded-2xl bg-red-500/12 border border-red-500/20 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5 text-red-500" />
            </div>
            <div className="text-left flex-1">
              <div className="text-[13.5px] font-display font-extrabold leading-tight">
                {t.leftPanel.title}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {displayCounts.all} {t.bottomBar.totalBuses} · Click to open
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* 6-City Sri Lanka Weather Popover (Opens Above Bottom Capsule When Weather Slot Is Clicked) */}
      <AnimatePresence>
        {showWeatherPopover && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="fixed right-6 bottom-[94px] z-[455] w-80 rounded-[26px] lal-glass-panel p-4 space-y-2.5 select-none"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-display font-extrabold text-slate-900 dark:text-white">
                Sri Lanka Corridor Meteorology
              </span>
              <button
                type="button"
                onClick={() => setShowWeatherPopover(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {weatherCities.map((c) => {
                const isSel = c.city === currentWeather.city;
                return (
                  <button
                    key={c.city}
                    type="button"
                    onClick={() => {
                      setSelectedWeatherCity(c.city);
                      setMapView([c.lat, c.lng], 11);
                      setShowWeatherPopover(false);
                    }}
                    className={`p-2.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                      isSel
                        ? 'bg-red-500/12 border-red-500/40'
                        : 'bg-white/70 dark:bg-slate-800/70 border-slate-200/70 dark:border-white/10 hover:border-red-300'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="text-xs font-display font-extrabold text-slate-900 dark:text-white">
                        {c.city}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {c.advisory || `${c.humidityPct}% RH`}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className="text-xs font-black text-slate-900 dark:text-white">
                        {c.tempC}°C
                      </div>
                      <div className="text-[9.5px] text-slate-400 flex items-center justify-end gap-1">
                        <Wind className="w-2.5 h-2.5" />
                        {c.windKmh} km/h
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Unified Full-Width Bottom Spatial Glass Status + Weather + Live SLST Clock Capsule */}
      <div
        aria-label="Fleet status summary, Sri Lanka weather, and live SLST clock"
        className="fixed left-4 right-4 bottom-4 h-[68px] rounded-[24px] lal-glass-panel z-[445] grid grid-cols-7 divide-x divide-slate-200/75 dark:divide-white/10 items-center px-3 select-none transition-all duration-300 overflow-x-auto no-scrollbar"
      >
        {/* 1. Total Buses */}
        <button
          type="button"
          onClick={() => {
            setFilterStatus('all');
            setShowLeftPanel(true);
          }}
          className={`flex items-center justify-center gap-3 px-2 py-1.5 rounded-2xl transition-all text-left ${
            showLeftPanel && filterStatus === 'all'
              ? 'bg-red-500/10'
              : 'hover:bg-slate-100/60 dark:hover:bg-white/5'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-rose-500/12 dark:bg-rose-500/20 border border-rose-200/80 dark:border-rose-500/30 flex items-center justify-center text-red-500 shrink-0">
            <BusIcon className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-display font-black text-slate-900 dark:text-white leading-none tabular-nums">
              {displayCounts.all}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {t.bottomBar.totalBuses}
            </div>
          </div>
        </button>

        {/* 2. Moving */}
        <button
          type="button"
          onClick={() => {
            setFilterStatus('moving');
            setShowLeftPanel(true);
          }}
          className={`flex items-center justify-center gap-3 px-2 py-1.5 rounded-2xl transition-all text-left ${
            filterStatus === 'moving'
              ? 'bg-emerald-500/10'
              : 'hover:bg-slate-100/60 dark:hover:bg-white/5'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-500/12 dark:bg-emerald-500/20 border border-emerald-200/80 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <Play className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-display font-black text-slate-900 dark:text-white leading-none tabular-nums">
              {displayCounts.moving}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {t.bottomBar.moving}
            </div>
          </div>
        </button>

        {/* 3. Idle */}
        <button
          type="button"
          onClick={() => {
            setFilterStatus('idle');
            setShowLeftPanel(true);
          }}
          className={`flex items-center justify-center gap-3 px-2 py-1.5 rounded-2xl transition-all text-left ${
            filterStatus === 'idle'
              ? 'bg-blue-500/10'
              : 'hover:bg-slate-100/60 dark:hover:bg-white/5'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-blue-500/12 dark:bg-blue-500/20 border border-blue-200/80 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
            <Pause className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-display font-black text-slate-900 dark:text-white leading-none tabular-nums">
              {displayCounts.idle}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {t.bottomBar.idle}
            </div>
          </div>
        </button>

        {/* 4. Offline */}
        <button
          type="button"
          onClick={() => {
            setFilterStatus('offline');
            setShowLeftPanel(true);
          }}
          className={`flex items-center justify-center gap-3 px-2 py-1.5 rounded-2xl transition-all text-left ${
            filterStatus === 'offline'
              ? 'bg-slate-500/10'
              : 'hover:bg-slate-100/60 dark:hover:bg-white/5'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-slate-200/80 dark:bg-slate-800/90 border border-slate-300/60 dark:border-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
            <Power className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-display font-black text-slate-900 dark:text-white leading-none tabular-nums">
              {displayCounts.offline}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {t.bottomBar.offline}
            </div>
          </div>
        </button>

        {/* 5. Maintenance */}
        <button
          type="button"
          onClick={() => setActiveMenuTab('fleet')}
          title="View 10,000 km Workshop Service & Maintenance Queue"
          className="flex items-center justify-center gap-3 px-2 py-1.5 rounded-2xl hover:bg-slate-100/60 dark:hover:bg-white/5 transition-all text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-rose-500/12 dark:bg-rose-500/20 border border-rose-200/80 dark:border-rose-500/30 flex items-center justify-center text-red-500 shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <div className="text-lg font-display font-black text-slate-900 dark:text-white leading-none tabular-nums">
              {displayCounts.maintenance}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {t.bottomBar.maintenance}
            </div>
          </div>
        </button>

        {/* 6. Live Multi-City Sri Lanka Weather (Click for 6-City Popover) */}
        <button
          type="button"
          onClick={() => setShowWeatherPopover((v) => !v)}
          title={`${currentWeather.city}: ${currentWeather.tempC}°C — Click to inspect all 6 Sri Lanka cities`}
          className="flex items-center justify-center gap-2.5 px-2 py-1.5 rounded-2xl hover:bg-slate-100/60 dark:hover:bg-white/5 transition-all text-left"
        >
          {currentWeather.condition === 'rain' ||
          currentWeather.condition === 'monsoon_storm' ? (
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
              <CloudRain className="w-4 h-4" />
            </div>
          ) : currentWeather.condition === 'hill_mist' ? (
            <div className="w-9 h-9 rounded-xl bg-slate-500/15 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0">
              <CloudFog className="w-4 h-4" />
            </div>
          ) : currentWeather.condition === 'clear' ? (
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
              <Sun className="w-4 h-4" />
            </div>
          ) : (
            <svg
              width="30"
              height="30"
              viewBox="0 0 36 36"
              fill="none"
              className="shrink-0"
            >
              <circle cx="22" cy="13" r="6" fill="#facc15" />
              <path
                d="M11 26h13a5 5 0 0 0 .6-9.96A7 7 0 0 0 11.3 15 4.5 4.5 0 0 0 11 24z"
                fill={theme === 'dark' ? '#e2e8f0' : '#ffffff'}
                fillOpacity={theme === 'dark' ? '0.9' : '0.95'}
                stroke={theme === 'dark' ? '#ffffff' : '#64748b'}
                strokeWidth="1.6"
              />
            </svg>
          )}
          <div>
            <div className="text-sm font-display font-black text-slate-900 dark:text-white leading-tight whitespace-nowrap tabular-nums">
              {currentWeather.tempC}°C
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {currentWeather.city}
            </div>
          </div>
        </button>

        {/* 7. Live Ticking Sri Lanka Standard Time (SLST UTC+5:30) */}
        <div
          title="Live Sri Lanka Standard Time (Asia/Colombo UTC+5:30)"
          className="flex items-center justify-center gap-2.5 px-2"
        >
          <div className="w-9 h-9 rounded-xl bg-slate-200/75 dark:bg-slate-800/80 border border-slate-300/60 dark:border-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-mono font-black text-slate-900 dark:text-white leading-tight whitespace-nowrap flex items-center gap-1.5 tabular-nums">
              <span>{slstClock.timeStr}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </div>
            <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {slstClock.dateStr}
            </div>
          </div>
        </div>
      </div>

      {/* Right Selected 3D Bus Detail Cockpit & Inline Route Playback Controller */}
      <BusDetailPanel />
    </div>
  );
};
