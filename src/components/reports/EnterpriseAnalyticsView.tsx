import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  FileSpreadsheet,
  Gauge,
  History,
  MapPin,
  Navigation,
  Play,
  RefreshCw,
  Route as RouteIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';
import {
  calculateDistanceKm,
  exportToCsv,
  formatColomboTime,
} from '../../utils/geo';

interface TelemetryPointRow {
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  accuracyMeters: number | null;
  signalQuality: string;
  gpsTimestamp: number;
  serverTimestamp: number;
}

export const EnterpriseAnalyticsView: React.FC = () => {
  const { trips, selectBus, setActiveMenuTab, startBusPlayback, authToken } =
    useBusStore();
  const { systemMode, vehicles } = useHardwareStore();
  const fleet = useActiveFleetBuses();

  const isRealMode = systemMode === 'real_hardware';
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [selectedTripId, setSelectedTripId] = useState<string>(
    trips[0]?.id || ''
  );
  const [realHistory, setRealHistory] = useState<TelemetryPointRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Pick first available vehicle or trip automatically
  useEffect(() => {
    if (isRealMode) {
      if (
        vehicles.length > 0 &&
        (!selectedVehicleId || !vehicles.some((v) => v.id === selectedVehicleId))
      ) {
        setSelectedVehicleId(vehicles[0].id);
      }
    } else if (
      trips.length > 0 &&
      (!selectedTripId || !trips.some((t) => t.id === selectedTripId))
    ) {
      setSelectedTripId(trips[0].id);
    }
  }, [isRealMode, vehicles, selectedVehicleId, trips, selectedTripId]);

  const fetchRealTelemetry = useCallback(async () => {
    if (!isRealMode || !selectedVehicleId) {
      setRealHistory([]);
      return;
    }
    setLoadingHistory(true);
    try {
      const token =
        authToken || sessionStorage.getItem('perovin_jwt_token') || '';
      const res = await fetch(
        `/api/hardware/vehicles/${encodeURIComponent(selectedVehicleId)}/telemetry?limit=200`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { history?: TelemetryPointRow[] };
        setRealHistory(Array.isArray(data.history) ? data.history : []);
      }
    } catch {
      // handled cleanly
    } finally {
      setLoadingHistory(false);
    }
  }, [isRealMode, selectedVehicleId, authToken]);

  useEffect(() => {
    void fetchRealTelemetry();
  }, [fetchRealTelemetry]);

  const activeVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) || null,
    [vehicles, selectedVehicleId]
  );

  const activeTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || trips[0] || null,
    [trips, selectedTripId]
  );

  const realStats = useMemo(() => {
    const validPts = realHistory.filter(
      (p) =>
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        !(p.lat === 0 && p.lng === 0)
    );
    let distKm = 0;
    for (let i = 1; i < validPts.length; i++) {
      const seg = calculateDistanceKm(
        validPts[i - 1].lat,
        validPts[i - 1].lng,
        validPts[i].lat,
        validPts[i].lng
      );
      if (seg < 5) distKm += seg; // ignore GPS cold-start jumps
    }
    const peakSpeed = validPts.reduce((m, p) => Math.max(m, p.speedKmh), 0);
    const movingPts = validPts.filter((p) => p.speedKmh >= 3);
    const avgSpeed = movingPts.length
      ? Math.round(
          movingPts.reduce((s, p) => s + p.speedKmh, 0) / movingPts.length
        )
      : 0;
    const latestAcc =
      validPts.length > 0
        ? validPts[validPts.length - 1].accuracyMeters
        : activeVehicle?.latestPosition?.accuracyMeters ?? null;

    const chartData = validPts.slice(-80).map((p) => ({
      time: formatColomboTime(p.gpsTimestamp || p.serverTimestamp),
      speedKmh: p.speedKmh,
      heading: p.heading,
    }));

    return {
      validPts,
      distKm: Number(distKm.toFixed(2)),
      peakSpeed,
      avgSpeed,
      latestAcc,
      chartData,
    };
  }, [realHistory, activeVehicle]);

  const demoChartData = useMemo(() => {
    if (!activeTrip) return [];
    return activeTrip.pathHistory.map((pt) => ({
      time: formatColomboTime(pt.timestamp),
      speedKmh: pt.speedKmh,
      town: pt.town,
    }));
  }, [activeTrip]);

  const handleExportCsv = () => {
    if (isRealMode && activeVehicle) {
      exportToCsv(
        `LAL-${activeVehicle.vehicleCode}-Speed-Distance-Report.csv`,
        realStats.validPts.map((p) => ({
          VehicleCode: activeVehicle.vehicleCode,
          RegistrationPlate: activeVehicle.registrationNumber,
          Route: activeVehicle.routeName,
          TimeSLST: formatColomboTime(p.gpsTimestamp || p.serverTimestamp),
          Latitude: p.lat,
          Longitude: p.lng,
          SpeedKmh: p.speedKmh,
          HeadingDeg: p.heading,
          AccuracyMeters: p.accuracyMeters ?? '',
          SignalQuality: p.signalQuality,
        }))
      );
      return;
    }

    if (activeTrip) {
      exportToCsv(
        `LAL-${activeTrip.numberPlate.replace(/\s+/g, '-')}-Trip-Report.csv`,
        activeTrip.pathHistory.map((pt) => ({
          NumberPlate: activeTrip.numberPlate,
          Route: activeTrip.routeName,
          Date: activeTrip.date,
          TimeSLST: formatColomboTime(pt.timestamp),
          Town: pt.town,
          Latitude: pt.lat,
          Longitude: pt.lng,
          SpeedKmh: pt.speedKmh,
        }))
      );
    }
  };

  const chartSeries = isRealMode ? realStats.chartData : demoChartData;

  return (
    <div className="min-h-screen w-full bg-[#edf2f9] dark:bg-[#070c18] pt-[118px] md:pt-[134px] lg:pt-24 pb-8 lg:pb-12 pl-4 md:pl-6 lg:pl-24 pr-4 md:pr-6 overflow-x-hidden overflow-y-auto transition-colors duration-300">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header Bar */}
        <div className="rounded-[28px] lal-glass-panel p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-red-600/12 border border-red-500/30 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-display font-extrabold text-slate-900 dark:text-white">
                Trip History &amp; Speed / Distance Report
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRealMode
                  ? 'Live recorded GPS speed profile, distance covered, and coordinate ledger from physical trackers'
                  : 'Demo route speed profiles, distance logs, and 3D historical playback'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isRealMode ? (
              <>
                <select
                  aria-label="Select physical bus"
                  value={selectedVehicleId}
                  onChange={(e) => setSelectedVehicleId(e.target.value)}
                  className="px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-display font-bold text-slate-800 dark:text-slate-100"
                >
                  {vehicles.length === 0 ? (
                    <option value="">No registered buses</option>
                  ) : (
                    vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vehicleCode} · {v.registrationNumber}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void fetchRealTelemetry()}
                  disabled={loadingHistory}
                  className="px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`}
                  />
                  Refresh
                </button>
              </>
            ) : (
              <select
                aria-label="Select demo trip"
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className="px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-display font-bold text-slate-800 dark:text-slate-100"
              >
                {trips.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.numberPlate} · {tr.routeName} ({tr.date})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-display font-bold flex items-center gap-1.5 shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export CSV
            </button>
          </div>
        </div>

        {/* 4 GPS Speed & Distance KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-blue-500">
            <span className="text-xs font-bold text-slate-400">
              Distance Recorded
            </span>
            <div className="text-2xl font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
              {isRealMode
                ? `${realStats.distKm} km`
                : `${activeTrip?.distanceKm ?? 0} km`}
            </div>
            <span className="text-[11px] text-slate-500">
              {isRealMode
                ? `Across ${realStats.validPts.length} valid GPS fixes`
                : activeTrip?.routeName || 'Highway route'}
            </span>
          </div>

          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-rose-500">
            <span className="text-xs font-bold text-slate-400">Peak Speed</span>
            <div className="text-2xl font-display font-extrabold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
              {isRealMode
                ? `${realStats.peakSpeed} km/h`
                : `${activeTrip?.maxSpeedKmh ?? 0} km/h`}
            </div>
            <span className="text-[11px] text-slate-500">
              Maximum GPS speed logged
            </span>
          </div>

          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-emerald-500">
            <span className="text-xs font-bold text-slate-400">
              Average Moving Speed
            </span>
            <div className="text-2xl font-display font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {isRealMode
                ? `${realStats.avgSpeed} km/h`
                : `${activeTrip?.avgSpeedKmh ?? 0} km/h`}
            </div>
            <span className="text-[11px] text-slate-500">
              Excluding parked stops (&lt; 3 km/h)
            </span>
          </div>

          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-amber-500">
            <span className="text-xs font-bold text-slate-400">
              {isRealMode ? 'GPS Accuracy / Active Buses' : 'Trip Window'}
            </span>
            <div className="text-2xl font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
              {isRealMode
                ? realStats.latestAcc != null
                  ? `±${realStats.latestAcc} m`
                  : `${fleet.length} Live`
                : `${activeTrip?.startTime || '—'} – ${activeTrip?.endTime || '—'}`}
            </div>
            <span className="text-[11px] text-slate-500">
              {isRealMode
                ? `${activeVehicle?.vehicleCode || 'No vehicle selected'}`
                : activeTrip?.date || ''}
            </span>
          </div>
        </div>

        {/* Speed Profile Graph */}
        <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Gauge className="w-4 h-4 text-red-600" />
                Speed Profile Over Time (km/h)
              </h3>
              <p className="text-[11px] text-slate-500">
                {isRealMode
                  ? `Last ${chartSeries.length} valid GPS speed readings for ${activeVehicle?.registrationNumber || 'selected bus'}`
                  : `Recorded speed curve for ${activeTrip?.numberPlate || 'selected trip'}`}
              </p>
            </div>
            {isRealMode && activeVehicle && (
              <button
                type="button"
                onClick={() => {
                  selectBus(activeVehicle.id, true);
                  setActiveMenuTab('map');
                }}
                className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold inline-flex items-center gap-1"
              >
                <MapPin className="w-3.5 h-3.5" />
                Locate on Map
              </button>
            )}
            {!isRealMode && activeTrip && (
              <button
                type="button"
                onClick={() => {
                  startBusPlayback(activeTrip.busId);
                  setActiveMenuTab('map');
                }}
                className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold inline-flex items-center gap-1"
              >
                <Play className="w-3.5 h-3.5" />
                Replay on 3D Map
              </button>
            )}
          </div>

          {chartSeries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-xs text-slate-400 gap-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
              <Activity className="w-6 h-6 text-slate-300" />
              <span>
                No valid GPS movement samples recorded yet for this vehicle.
              </span>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartSeries}>
                  <defs>
                    <linearGradient id="speedFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 10 }}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    unit=" km/h"
                    width={62}
                  />
                  <RechartsTooltip />
                  <Area
                    type="monotone"
                    dataKey="speedKmh"
                    name="Speed (km/h)"
                    stroke="#ef4444"
                    strokeWidth={2.2}
                    fill="url(#speedFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Recorded GPS Samples / Trip Ledger Table */}
        {isRealMode ? (
          <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 overflow-hidden shadow-xl">
            <div className="p-5 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-blue-500" />
                  Recent GPS Coordinate &amp; Speed Log (
                  {realStats.validPts.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Newest readings first (SLST Asia/Colombo)
                </p>
              </div>
            </div>

            {realStats.validPts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Waiting for GPS telemetry points from{' '}
                {activeVehicle?.vehicleCode || 'selected bus'}.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100/80 dark:bg-slate-800 text-[10.5px] font-bold uppercase text-slate-500 sticky top-0">
                    <tr>
                      <th className="py-3 px-4">Time (SLST)</th>
                      <th className="py-3 px-4">Coordinates</th>
                      <th className="py-3 px-4">Speed</th>
                      <th className="py-3 px-4">Heading</th>
                      <th className="py-3 px-4">Accuracy</th>
                      <th className="py-3 px-4">Signal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800 font-mono">
                    {realStats.validPts
                      .slice()
                      .reverse()
                      .slice(0, 60)
                      .map((p, idx) => (
                        <tr
                          key={`${p.serverTimestamp}-${idx}`}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="py-2.5 px-4 text-slate-700 dark:text-slate-200">
                            {formatColomboTime(
                              p.gpsTimestamp || p.serverTimestamp
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                            {p.lat.toFixed(6)}, {p.lng.toFixed(6)}
                          </td>
                          <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">
                            {p.speedKmh} km/h
                          </td>
                          <td className="py-2.5 px-4 text-slate-500">
                            {p.heading}°
                          </td>
                          <td className="py-2.5 px-4 text-slate-500">
                            {p.accuracyMeters != null
                              ? `±${p.accuracyMeters} m`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-4 uppercase text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                            {p.signalQuality}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 overflow-hidden shadow-xl">
            <div className="p-5 border-b border-slate-200/70 dark:border-slate-800">
              <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <RouteIcon className="w-4 h-4 text-red-600" />
                Recorded Highway Trips &amp; 3D Route Replay Ledger
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-800 text-[10.5px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Coach</th>
                    <th className="py-3 px-3">Highway Route</th>
                    <th className="py-3 px-3">Distance / Speed</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                  {trips.map((tr) => (
                    <tr
                      key={tr.id}
                      onClick={() => setSelectedTripId(tr.id)}
                      className={`cursor-pointer hover:bg-white/60 dark:hover:bg-slate-800/50 ${
                        tr.id === activeTrip?.id
                          ? 'bg-red-50/60 dark:bg-red-950/20'
                          : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono font-extrabold text-xs border border-slate-900">
                          {tr.numberPlate}
                        </span>
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          {tr.driverName}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {tr.routeName}
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          {tr.date} · {tr.startTime} – {tr.endTime}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {tr.distanceKm} km
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          Avg {tr.avgSpeedKmh} · Max {tr.maxSpeedKmh} km/h
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startBusPlayback(tr.busId);
                            setActiveMenuTab('map');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-display font-bold inline-flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" />
                          Replay
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
