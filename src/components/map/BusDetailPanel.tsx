import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  Navigation,
  X,
  MapPin,
  Gauge,
  Fuel,
  PlusCircle,
  ArrowRight,
  Clock,
  Radio,
  SatelliteDish,
  Camera,
  AlertTriangle,
  Globe2,
  Users,
  Snowflake,
  HeartPulse,
  Send,
  MessageSquare,
  Compass,
} from 'lucide-react';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';
import { formatColomboTime } from '../../utils/geo';
import { TRANSLATIONS } from '../../i18n/translations';

function compassCard(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

export const BusDetailPanel: React.FC = () => {
  const {
    routes,
    selectedBusId,
    followBusId,
    theme,
    lang,
    trips,
    playbackActive,
    playbackTripId,
    playbackIndex,
    playbackPlaying,
    playbackSpeed,
    selectBus,
    toggleFollowBus,
    setBusTrackingMode,
    simulateLiveGpsRoadPing,
    changeBusRoute,
    startBusPlayback,
    stopBusPlayback,
    setPlaybackIndex,
    togglePlaybackPlaying,
    setPlaybackSpeed,
    openStreetViewForBus,
    sendDispatchMessage,
  } = useBusStore();

  const { systemMode, setCctvModalVehicleId } = useHardwareStore();
  const activeBuses = useActiveFleetBuses();
  const t = TRANSLATIONS[lang];

  const [showDispatchBox, setShowDispatchBox] = useState<boolean>(false);
  const [dispatchDraft, setDispatchDraft] = useState<string>('');

  const selectedBus = useMemo(
    () => activeBuses.find((b) => b.id === selectedBusId) || null,
    [activeBuses, selectedBusId]
  );

  const activeTrip = useMemo(
    () => trips.find((tr) => tr.id === playbackTripId) || trips[0],
    [trips, playbackTripId]
  );

  useEffect(() => {
    if (!playbackActive || !playbackPlaying || !activeTrip) return;
    const maxIdx = activeTrip.pathHistory.length - 1;
    const intervalMs = Math.max(120, Math.round(700 / playbackSpeed));

    const timer = setInterval(() => {
      const cur = useBusStore.getState().playbackIndex;
      if (cur >= maxIdx) {
        useBusStore.getState().togglePlaybackPlaying();
      } else {
        setPlaybackIndex(cur + 1);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [
    playbackActive,
    playbackPlaying,
    playbackSpeed,
    activeTrip,
    setPlaybackIndex,
  ]);

  const isMoving =
    selectedBus?.status === 'moving' || selectedBus?.status === 'overspeeding';
  const isFollowing = selectedBus ? followBusId === selectedBus.id : false;

  const displayOrigin =
    selectedBus?.startTown === 'Colombo'
      ? 'Colombo (Pettah)'
      : selectedBus?.startTown || 'Colombo (Pettah)';
  const displayDest =
    selectedBus?.endTown === 'Pettah'
      ? 'Kandy'
      : selectedBus?.endTown || 'Kandy';

  const routeProgressPct = selectedBus
    ? Math.max(
        2,
        Math.min(
          99,
          Math.round(
            (selectedBus.direction === 1
              ? selectedBus.progressAlongRoute
              : 1 - selectedBus.progressAlongRoute) * 100
          )
        )
      )
    : 0;

  const heroImageSrc =
    theme === 'dark' ? '/lal-3d-coach-dark.jpg' : '/lal-3d-coach-light.jpg';

  return (
    <>
      <AnimatePresence>
        {selectedBus && (
          <motion.aside
            key={selectedBus.id}
            initial={{ opacity: 0, x: 28, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 28, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            aria-label={`Selected bus ${selectedBus.numberPlate}`}
            className="fixed right-4 top-[82px] bottom-[98px] z-[450] w-[368px] max-w-[calc(100vw-2rem)] rounded-[28px] lal-glass-panel p-4 flex flex-col justify-between select-none overflow-y-auto no-scrollbar"
          >
            <div>
              {/* 3D Red Lanka Ashok Leyland Coach Hero Studio Banner */}
              <div className="relative w-full h-34 rounded-[22px] overflow-hidden bg-slate-900 shadow-lg border border-white/80 dark:border-white/15">
                <img
                  src={heroImageSrc}
                  alt={`${selectedBus.numberPlate} - ${selectedBus.model}`}
                  className="w-full h-36 object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/25 pointer-events-none" />

                {/* Top-Left Google Street View Quick Badge */}
                <button
                  type="button"
                  onClick={() => openStreetViewForBus(selectedBus.id)}
                  title="Open Live Google Street View & Google Earth 3D"
                  className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-slate-950/75 hover:bg-slate-950/95 backdrop-blur-md text-amber-300 text-[10px] font-display font-extrabold border border-white/20 flex items-center gap-1 shadow-md transition-transform hover:scale-105"
                >
                  <Globe2 className="w-3 h-3" />
                  <span>Street View &amp; Earth</span>
                </button>

                {/* Top-Right Close Hit Target */}
                <button
                  type="button"
                  onClick={() => selectBus(null)}
                  aria-label={t.rightCard.deselectBus}
                  title={t.rightCard.deselectBus}
                  className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-slate-950/65 hover:bg-slate-950/95 backdrop-blur-md text-white flex items-center justify-center border border-white/20 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {/* Bottom-Left Heading Compass Overlay */}
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
                  <span className="px-2 py-0.5 rounded-md lal-plate-badge font-mono font-black text-[11px]">
                    {selectedBus.numberPlate}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-[10px] font-mono font-bold text-white inline-flex items-center gap-1 tabular-nums">
                    <Compass className="w-3 h-3 text-amber-400" />
                    {Math.round(selectedBus.heading)}°{' '}
                    {compassCard(selectedBus.heading)}
                  </span>
                </div>
              </div>

              {/* Plate Title + Status Badge + Driver & Model Subtitle */}
              <div className="mt-3 px-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-display font-black text-slate-900 dark:text-white tracking-tight leading-none">
                    {selectedBus.numberPlate}
                  </h2>

                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-display font-bold ${
                      isMoving
                        ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/30'
                        : selectedBus.status === 'idle'
                          ? 'bg-blue-500/15 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-500/25'
                          : 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/25'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isMoving
                          ? 'bg-emerald-500 animate-pulse'
                          : selectedBus.status === 'idle'
                            ? 'bg-blue-500'
                            : 'bg-slate-400'
                      }`}
                    />
                    {isMoving
                      ? t.leftPanel.moving
                      : selectedBus.status === 'idle'
                        ? t.leftPanel.idle
                        : t.leftPanel.offline}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                  <span className="truncate">{selectedBus.model}</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                    {selectedBus.driverName}
                  </span>
                </div>
              </div>

              {/* Origin → Destination Route Card + Stop-by-Stop Live Progress */}
              <div className="mt-2.5 p-2.5 rounded-2xl bg-white/92 dark:bg-[#111c33]/90 border border-slate-200/80 dark:border-white/10 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-display font-bold text-slate-800 dark:text-slate-100">
                  <div className="flex items-center gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-red-500 fill-red-500/20 shrink-0" />
                    <span className="truncate">{displayOrigin}</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <div className="flex items-center gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-emerald-500 fill-emerald-500/20 shrink-0" />
                    <span className="truncate">{displayDest}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-500 to-emerald-500 transition-all duration-500"
                      style={{ width: `${routeProgressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="truncate max-w-[215px]">
                      Via:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {selectedBus.currentTown}
                      </strong>
                    </span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {routeProgressPct}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-white/10 text-[10.5px]">
                  <select
                    aria-label="Change bus route"
                    value={selectedBus.routeId}
                    onChange={(e) =>
                      changeBusRoute(selectedBus.id, e.target.value, 0.04)
                    }
                    className="bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 focus:outline-none truncate max-w-[175px]"
                  >
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        Rt {r.routeNumber}: {r.startTown} → {r.endTown}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2 font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                    <span>
                      {Math.round(selectedBus.remainingDistanceKm ?? 48)} km left
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5">
                      <Clock className="w-3 h-3" />
                      {selectedBus.estimatedArrivalTime || 'ETA'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cabin Occupancy, AC Climate & Digital-Twin Health Strip */}
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10.5px]">
                <div className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#111c33]/85 border border-slate-200/75 dark:border-white/10 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <div className="truncate">
                    <div className="font-mono font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">
                      {selectedBus.passengerCount ?? 36}/
                      {selectedBus.seatCapacity ?? 54}
                    </div>
                    <div className="text-[9.5px] text-slate-400">Seats</div>
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#111c33]/85 border border-slate-200/75 dark:border-white/10 flex items-center gap-1.5">
                  <Snowflake className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <div className="truncate">
                    <div className="font-mono font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">
                      {selectedBus.cabinTempC ?? 24}°C
                    </div>
                    <div className="text-[9.5px] text-slate-400">
                      {selectedBus.acOn ? 'AC Active' : 'Vent'}
                    </div>
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-[#111c33]/85 border border-slate-200/75 dark:border-white/10 flex items-center gap-1.5">
                  <HeartPulse
                    className={`w-3.5 h-3.5 shrink-0 ${
                      (selectedBus.healthScore ?? 88) < 60
                        ? 'text-rose-500'
                        : 'text-emerald-500'
                    }`}
                  />
                  <div className="truncate">
                    <div className="font-mono font-extrabold text-slate-900 dark:text-white leading-tight tabular-nums">
                      {selectedBus.healthScore ?? 88}%
                    </div>
                    <div className="text-[9.5px] text-slate-400">Twin Health</div>
                  </div>
                </div>
              </div>

              {/* Dual Operating Mode Switcher OR Real Hardware Telemetry Strip */}
              {selectedBus.dataSource === 'real_hardware' ||
              systemMode === 'real_hardware' ? (
                <div className="mt-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[10.5px] space-y-1">
                  <div className="flex items-center justify-between font-display font-extrabold text-emerald-700 dark:text-emerald-300">
                    <span className="flex items-center gap-1">
                      <SatelliteDish className="w-3.5 h-3.5" />
                      REAL HARDWARE TELEMETRY
                    </span>
                    <span className="font-mono">
                      {selectedBus.vehicleCode || selectedBus.id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    <span>IMEI: {selectedBus.imei}</span>
                    <span>
                      {selectedBus.gpsTimestamp
                        ? `Fix: ${formatColomboTime(selectedBus.gpsTimestamp)}`
                        : 'Waiting fix'}
                    </span>
                  </div>
                  {selectedBus.isStaleLastKnown && (
                    <div className="flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold text-[10px]">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>GPS Offline — Showing Last-Known Location</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-1.5 bg-slate-100/90 dark:bg-[#111c33]/85 p-1 rounded-xl border border-slate-200/80 dark:border-white/10 text-[10.5px] font-display font-bold">
                  <button
                    type="button"
                    onClick={() =>
                      setBusTrackingMode(selectedBus.id, 'simulation')
                    }
                    className={`flex-1 py-1 px-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                      (selectedBus.trackingMode || 'simulation') === 'simulation'
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    <Radio className="w-3 h-3" />
                    <span>Demo Sim</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBusTrackingMode(selectedBus.id, 'live_gps')
                    }
                    className={`flex-1 py-1 px-2 rounded-lg flex items-center justify-center gap-1 transition-all ${
                      selectedBus.trackingMode === 'live_gps'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    <SatelliteDish className="w-3 h-3" />
                    <span>Road Snap</span>
                  </button>
                  {selectedBus.trackingMode === 'live_gps' && (
                    <button
                      type="button"
                      onClick={() => simulateLiveGpsRoadPing(selectedBus.id)}
                      className="py-1 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-sm whitespace-nowrap"
                      title="Send Test Demo GPS Coordinates Snapped to Road Geometry"
                    >
                      Demo Ping
                    </button>
                  )}
                </div>
              )}

              {/* 4-Column Instrument Cluster: Speed | Travelled | Fuel | Engine */}
              <div className="mt-2.5 grid grid-cols-4 gap-2">
                <div className="py-2.5 px-1.5 rounded-2xl bg-white/92 dark:bg-[#111c33]/90 border border-slate-200/80 dark:border-white/10 shadow-sm flex flex-col items-center justify-center text-center">
                  <Gauge className="w-4 h-4 text-red-500 mb-1" />
                  <div className="text-slate-900 dark:text-white font-display font-black leading-none whitespace-nowrap tabular-nums">
                    <span className="text-[15px]">{selectedBus.speedKmh}</span>{' '}
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      km/h
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                    {t.rightCard.speed}
                  </span>
                </div>

                <div className="py-2.5 px-1.5 rounded-2xl bg-white/92 dark:bg-[#111c33]/90 border border-slate-200/80 dark:border-white/10 shadow-sm flex flex-col items-center justify-center text-center">
                  <svg
                    className="w-4 h-4 text-blue-500 mb-1"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 19L8 5" />
                    <path d="M20 19L16 5" />
                    <path d="M12 6v2" />
                    <path d="M12 11v2" />
                    <path d="M12 16v2" />
                  </svg>
                  <div className="text-slate-900 dark:text-white font-display font-black leading-none whitespace-nowrap tabular-nums">
                    <span className="text-[15px]">
                      {Math.round(selectedBus.distanceTodayKm)}
                    </span>{' '}
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      km
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                    {t.rightCard.travelled}
                  </span>
                </div>

                <div className="py-2.5 px-1.5 rounded-2xl bg-white/92 dark:bg-[#111c33]/90 border border-slate-200/80 dark:border-white/10 shadow-sm flex flex-col items-center justify-center text-center">
                  <Fuel className="w-4 h-4 text-amber-500 mb-1" />
                  <div className="text-slate-900 dark:text-white font-display font-black leading-none whitespace-nowrap tabular-nums">
                    <span className="text-[15px]">
                      {selectedBus.fuelLevelPct}%
                    </span>
                  </div>
                  <div className="w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mt-1 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        selectedBus.fuelLevelPct < 35
                          ? 'bg-rose-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${selectedBus.fuelLevelPct}%` }}
                    />
                  </div>
                </div>

                <div className="py-2.5 px-1.5 rounded-2xl bg-white/92 dark:bg-[#111c33]/90 border border-slate-200/80 dark:border-white/10 shadow-sm flex flex-col items-center justify-center text-center">
                  <svg
                    className="w-4 h-4 text-emerald-500 mb-1"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="5" y="8" width="14" height="10" rx="2" />
                    <path d="M9 8V5h6v3" />
                    <path d="M2 12h3" />
                    <path d="M19 12h3" />
                  </svg>
                  <div
                    className={`text-[15px] font-display font-black leading-none ${
                      selectedBus.engineOn
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {selectedBus.engineOn ? t.rightCard.on : t.rightCard.off}
                  </div>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                    {t.rightCard.engine}
                  </span>
                </div>
              </div>

              {/* Collapsible Two-Way Driver Dispatch Box */}
              {showDispatchBox && (
                <div className="mt-2.5 p-2.5 rounded-2xl bg-slate-100/95 dark:bg-slate-900/90 border border-slate-200 dark:border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-display font-extrabold text-slate-500 uppercase">
                    <span>Dispatch → {selectedBus.driverName}</span>
                    <span className="font-mono">{selectedBus.driverPhone}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      {
                        label: 'Speed Advisory',
                        msg: 'Reduce speed to corridor limit immediately.',
                        prio: 'urgent' as const,
                      },
                      {
                        label: 'Hill Retarder',
                        msg: 'Engage exhaust brake on hill descent.',
                        prio: 'advisory' as const,
                      },
                      {
                        label: 'Report ETA',
                        msg: 'Confirm station headway & passenger count.',
                        prio: 'routine' as const,
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          sendDispatchMessage(
                            selectedBus.id,
                            preset.msg,
                            preset.prio
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!dispatchDraft.trim()) return;
                      sendDispatchMessage(
                        selectedBus.id,
                        dispatchDraft,
                        'advisory'
                      );
                      setDispatchDraft('');
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={dispatchDraft}
                      onChange={(e) => setDispatchDraft(e.target.value)}
                      placeholder="Type cab message…"
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="p-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white"
                      title="Send to Cab Terminal"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Action Pill Stack */}
            <div className="mt-3 space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => openStreetViewForBus(selectedBus.id)}
                  className="py-2 px-3 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-display font-extrabold text-[11px] shadow-md flex items-center justify-center gap-1.5 transition-all"
                >
                  <Globe2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Google Street View</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCctvModalVehicleId(selectedBus.id)}
                  className="py-2 px-3 rounded-full bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-display font-extrabold text-[11px] border border-white/15 shadow-md flex items-center justify-center gap-1.5 transition-all"
                >
                  <Camera className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">4-CH Live CCTV</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  playbackActive
                    ? stopBusPlayback()
                    : startBusPlayback(selectedBus.id)
                }
                className="w-full py-2.5 px-4 rounded-full bg-gradient-to-r from-red-600 via-red-500 to-red-600 hover:from-red-500 hover:to-red-600 text-white font-display font-extrabold text-xs border border-red-400/50 shadow-[0_10px_25px_rgba(239,68,68,0.4)] flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.rightCard.playbackRoute}</span>
              </button>

              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleFollowBus(selectedBus.id)}
                  className={`col-span-3 py-2 px-3 rounded-full font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all border shadow-sm ${
                    isFollowing
                      ? 'bg-emerald-500 text-white border-emerald-400 shadow-emerald-500/25'
                      : 'bg-white/90 dark:bg-[#111c33]/85 hover:bg-white dark:hover:bg-[#1a2947] text-slate-800 dark:text-white border-slate-200/90 dark:border-white/15'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {isFollowing
                      ? t.rightCard.followingBus
                      : t.rightCard.followBus}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDispatchBox((v) => !v)}
                  className={`col-span-2 py-2 px-3 rounded-full font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-all border shadow-sm ${
                    showDispatchBox
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900'
                      : 'bg-white/90 dark:bg-[#111c33]/85 hover:bg-white dark:hover:bg-[#1a2947] text-slate-800 dark:text-white border-slate-200/90 dark:border-white/15'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Dispatch</span>
                </button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Inline Route Playback Floating Controller */}
      <AnimatePresence>
        {playbackActive && activeTrip && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[455] w-[420px] max-w-[92vw] rounded-3xl lal-glass-panel p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-extrabold text-red-600 flex items-center gap-1.5 truncate">
                <Navigation className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Replay: {activeTrip.numberPlate} ({activeTrip.routeName})
                </span>
              </span>
              <button
                type="button"
                onClick={stopBusPlayback}
                className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-white truncate">
                {activeTrip.pathHistory[playbackIndex]?.town}
              </span>
              <span className="font-mono font-extrabold text-red-600 tabular-nums">
                {activeTrip.pathHistory[playbackIndex]?.speedKmh} km/h ·{' '}
                {formatColomboTime(
                  activeTrip.pathHistory[playbackIndex]?.timestamp || Date.now()
                )}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(0, activeTrip.pathHistory.length - 1)}
              value={playbackIndex}
              onChange={(e) => setPlaybackIndex(Number(e.target.value))}
              className="w-full accent-red-600 cursor-pointer"
            />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={togglePlaybackPlaying}
                  className="px-3.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  {playbackPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" /> Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPlaybackIndex(0)}
                  className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                {([1, 2, 5, 10] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackSpeed(spd)}
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold ${
                      playbackSpeed === spd
                        ? 'bg-red-600 text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
