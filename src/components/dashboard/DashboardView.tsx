import React, { useMemo, useState } from 'react';
import {
  Fuel,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Gauge,
  Thermometer,
  Share2,
  MapPin,
  Globe2,
} from 'lucide-react';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';
import { exportToCsv } from '../../utils/geo';

export const DashboardView: React.FC = () => {
  const {
    triggerFuelTheftSimulation,
    refuelBusTank,
    completeWorkshopService,
    selectBus,
    setActiveMenuTab,
    openShareModal,
    openStreetViewForBus,
  } = useBusStore();
  const buses = useActiveFleetBuses();

  const [tab, setTab] = useState<'fuel' | 'service'>('fuel');

  const stats = useMemo(() => {
    const avgKmPerLiter = (
      buses.reduce((acc, b) => acc + b.kmPerLiter, 0) /
      Math.max(1, buses.length)
    ).toFixed(2);
    const theftAlerts = buses.filter((b) => b.fuelTheftDetected).length;
    const serviceAlerts = buses.filter(
      (b) => b.serviceStatus === 'overdue' || b.serviceStatus === 'due_soon'
    ).length;
    const totalDistanceKm = Math.round(
      buses.reduce((acc, b) => acc + b.distanceTodayKm, 0)
    );
    return { avgKmPerLiter, theftAlerts, serviceAlerts, totalDistanceKm };
  }, [buses]);

  const handleExportCsv = () => {
    exportToCsv(
      `LAL-Fuel-And-10k-Service-Report.csv`,
      buses.map((b) => ({
        NumberPlate: b.numberPlate,
        Model: b.model,
        Route: b.routeName,
        FuelLevelLiters: `${b.fuelLevelLiters}L / ${b.fuelTankCapacityLiters}L (${b.fuelLevelPct}%)`,
        EfficiencyKmPerL: b.kmPerLiter,
        FuelTheftAlert: b.fuelTheftDetected
          ? `YES (-${b.fuelDropLiters}L)`
          : 'Normal',
        OdometerKm: b.odometerKm,
        LastServiceKm: b.lastServiceKm,
        NextServiceDueKm: b.nextServiceDueKm,
        ServiceStatus: b.serviceStatus.toUpperCase(),
        Workshop: b.workshopLocation,
      }))
    );
  };

  return (
    <div className="min-h-screen w-full bg-[#edf2f9] dark:bg-[#070c18] pt-24 pb-12 pl-24 pr-6 overflow-y-auto transition-colors duration-300">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Glass Summary Bar */}
        <div className="rounded-[28px] lal-glass-panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-extrabold text-slate-900 dark:text-white">
              CAN-Bus Fuel Telemetry & 10,000 km Workshop Service
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ultrasonic fuel level sensors on Ashok Leyland Viking & Eagle
              buses + automated 10,000 km service intervals
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center bg-slate-100/90 dark:bg-slate-800 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setTab('fuel')}
                className={`px-4 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                  tab === 'fuel'
                    ? 'bg-gradient-to-r from-red-500 to-red-600 text-white shadow-md'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Fuel className="w-4 h-4" />
                Ultrasonic Fuel & CAN-Bus
              </button>
              <button
                type="button"
                onClick={() => setTab('service')}
                className={`px-4 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                  tab === 'service'
                    ? 'bg-gradient-to-r from-red-500 to-red-600 text-white shadow-md'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Wrench className="w-4 h-4" />
                10,000 km Service Reminders ({stats.serviceAlerts})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-display font-bold flex items-center gap-1.5 shadow-md"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel
            </button>
          </div>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-emerald-500">
            <span className="text-xs font-bold text-slate-400">
              Fleet Fuel Efficiency
            </span>
            <div className="text-2xl font-display font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {stats.avgKmPerLiter} km/L
            </div>
            <span className="text-[11px] text-slate-500">
              Ultrasonic sensor calibrated
            </span>
          </div>

          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-rose-500">
            <span className="text-xs font-bold text-slate-400">
              Sudden Fuel Drop Alerts
            </span>
            <div className="text-2xl font-display font-extrabold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
              {stats.theftAlerts} Active
            </div>
            <span className="text-[11px] text-slate-500">
              &gt;15L stationary drop threshold
            </span>
          </div>

          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-amber-500">
            <span className="text-xs font-bold text-slate-400">
              10,000 km Service Due
            </span>
            <div className="text-2xl font-display font-extrabold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
              {stats.serviceAlerts} Buses
            </div>
            <span className="text-[11px] text-slate-500">
              LAL Workshop intervals
            </span>
          </div>

          <div className="rounded-3xl lal-glass-panel p-4 border-t-2 border-t-blue-500">
            <span className="text-xs font-bold text-slate-400">
              Today&apos;s Odometer Distance
            </span>
            <div className="text-2xl font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
              {stats.totalDistanceKm.toLocaleString()} km
            </div>
            <span className="text-[11px] text-slate-500">
              Across 7 Sri Lankan highways
            </span>
          </div>
        </div>

        {/* TAB 1: CAN-BUS & ULTRASONIC FUEL SENSOR CARDS */}
        {tab === 'fuel' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {buses.map((bus) => (
              <div
                key={bus.id}
                className={`rounded-3xl p-5 backdrop-blur-xl border shadow-lg transition-all space-y-3.5 ${
                  bus.fuelTheftDetected
                    ? 'bg-rose-50/95 dark:bg-rose-950/40 border-rose-400'
                    : 'bg-white/85 dark:bg-slate-900/80 border-white/90 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-mono font-extrabold text-xs border border-slate-900">
                        {bus.numberPlate}
                      </span>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                        {bus.model.replace('Ashok Leyland ', '')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Route {bus.routeNumber}: {bus.startTown} → {bus.endTown}
                    </div>
                  </div>

                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-extrabold text-xs">
                    {bus.kmPerLiter} km/L
                  </span>
                </div>

                {/* Ultrasonic Fuel Bar */}
                <div>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Fuel className="w-3.5 h-3.5 text-red-500" />
                      Ultrasonic Tank Sensor
                    </span>
                    <span className="font-mono text-slate-900 dark:text-white">
                      {bus.fuelLevelLiters}L / {bus.fuelTankCapacityLiters}L (
                      {bus.fuelLevelPct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        bus.fuelTheftDetected
                          ? 'bg-rose-600'
                          : bus.fuelLevelPct < 35
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${bus.fuelLevelPct}%` }}
                    />
                  </div>
                </div>

                {bus.fuelTheftDetected && (
                  <div className="p-2.5 rounded-2xl bg-rose-600 text-white text-[11px] font-bold flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Sudden -{bus.fuelDropLiters}L Theft Drop Detected!
                    </span>
                    <button
                      type="button"
                      onClick={() => refuelBusTank(bus.id)}
                      className="px-2 py-0.5 rounded bg-white text-rose-700 text-[10px] font-extrabold"
                    >
                      Reset
                    </button>
                  </div>
                )}

                {/* CAN-Bus Engine Telemetry */}
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-blue-500" />
                    <div>
                      <span className="text-slate-400 block text-[10px]">
                        CAN-Bus RPM
                      </span>
                      <span className="font-mono font-bold text-slate-800 dark:text-white">
                        {bus.engineRpm} RPM
                      </span>
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 flex items-center gap-2">
                    <Thermometer className="w-4 h-4 text-amber-500" />
                    <div>
                      <span className="text-slate-400 block text-[10px]">
                        Coolant Temp
                      </span>
                      <span className="font-mono font-bold text-slate-800 dark:text-white">
                        {bus.coolantTempC}°C
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => triggerFuelTheftSimulation(bus.id)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-bold"
                  >
                    Simulate -22L Fuel Drop
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openStreetViewForBus(bus.id)}
                      className="p-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      title="Open Live Google Street View & Earth"
                    >
                      <Globe2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openShareModal(bus.id)}
                      className="p-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      title="Share Passenger Live Link"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        selectBus(bus.id, true);
                        setActiveMenuTab('map');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      Map
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* TAB 2: EVERY-10,000 KM ODOMETER SERVICE REMINDERS */
          <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-2xl border border-white/90 dark:border-slate-800 overflow-hidden shadow-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100/80 dark:bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 px-5">Bus Plate & Model</th>
                  <th className="py-3.5 px-4">Current Odometer</th>
                  <th className="py-3.5 px-4">Last Service</th>
                  <th className="py-3.5 px-4">Next 10,000 km Due</th>
                  <th className="py-3.5 px-4">LAL Workshop</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                {buses.map((bus) => {
                  const kmRemaining = bus.nextServiceDueKm - bus.odometerKm;
                  return (
                    <tr
                      key={bus.id}
                      className="hover:bg-white/60 dark:hover:bg-slate-800/50"
                    >
                      <td className="py-3.5 px-5">
                        <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono font-extrabold text-xs border border-slate-900">
                          {bus.numberPlate}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {bus.model}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-extrabold text-slate-900 dark:text-white">
                        {bus.odometerKm.toLocaleString()} km
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {bus.lastServiceKm.toLocaleString()} km
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold">
                        {bus.nextServiceDueKm.toLocaleString()} km
                        <div className="text-[10px] text-slate-400">
                          {kmRemaining > 0
                            ? `${Math.round(kmRemaining)} km remaining`
                            : `${Math.abs(Math.round(kmRemaining))} km past due`}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 dark:text-slate-300">
                        {bus.workshopLocation}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            bus.serviceStatus === 'overdue'
                              ? 'bg-rose-500/15 text-rose-600'
                              : bus.serviceStatus === 'due_soon'
                                ? 'bg-amber-500/15 text-amber-600'
                                : 'bg-emerald-500/15 text-emerald-600'
                          }`}
                        >
                          {bus.serviceStatus === 'overdue'
                            ? 'Overdue (>10k km)'
                            : bus.serviceStatus === 'due_soon'
                              ? 'Due Soon (<800 km)'
                              : 'Interval OK'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => completeWorkshopService(bus.id)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 shadow-sm"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Log 10k Service
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
