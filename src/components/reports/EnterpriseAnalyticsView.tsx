import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ShieldCheck,
  HeartPulse,
  History,
  FileSpreadsheet,
  Printer,
  Fuel,
  Leaf,
  Users,
  TrendingUp,
  Mountain,
  AlertTriangle,
  Clock,
  Zap,
  CheckCircle2,
  Globe2,
  MapPin,
  Play,
  BatteryCharging,
  Disc,
  Droplets,
  MessageSquare,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { useActiveFleetBuses, useBusStore } from '../../store/useBusStore';
import { exportToCsv, formatColomboTime } from '../../utils/geo';

const PIE_COLORS = [
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#64748b',
];

const HOURLY_UTILIZATION = [
  { hour: '05:00', activePct: 48, fuelLiters: 190 },
  { hour: '07:00', activePct: 86, fuelLiters: 410 },
  { hour: '09:00', activePct: 92, fuelLiters: 465 },
  { hour: '11:00', activePct: 78, fuelLiters: 350 },
  { hour: '13:00', activePct: 74, fuelLiters: 330 },
  { hour: '15:00', activePct: 82, fuelLiters: 390 },
  { hour: '17:00', activePct: 95, fuelLiters: 490 },
  { hour: '19:00', activePct: 71, fuelLiters: 310 },
  { hour: '21:00', activePct: 44, fuelLiters: 175 },
];

export const EnterpriseAnalyticsView: React.FC = () => {
  const {
    routes,
    trips,
    dispatchMessages,
    recordHarshBrakingEvent,
    completeWorkshopService,
    selectBus,
    setActiveMenuTab,
    openStreetViewForBus,
    startBusPlayback,
    sendDispatchMessage,
  } = useBusStore();

  const fleet = useActiveFleetBuses();
  const [subTab, setSubTab] = useState<
    'executive' | 'digital_twin' | 'scorecards' | 'trips'
  >('executive');
  const [riskFilter, setRiskFilter] = useState<
    'all' | 'high' | 'moderate' | 'low'
  >('all');

  const kpis = useMemo(() => {
    const totalDistKm = fleet.reduce((s, b) => s + b.distanceTodayKm, 0);
    const avgKmPerL =
      fleet.reduce((s, b) => s + (b.kmPerLiter || 4.0), 0) /
      Math.max(1, fleet.length);
    const dieselLiters = totalDistKm / Math.max(2.5, avgKmPerL);
    const dieselCostLkr = Math.round(dieselLiters * 286); // Sri Lanka CPC Auto Diesel LKR 286/L
    const co2Kg = Math.round(dieselLiters * 2.68);

    const totalSeats = fleet.reduce((s, b) => s + (b.seatCapacity ?? 50), 0);
    const totalPax = fleet.reduce((s, b) => s + (b.passengerCount ?? 0), 0);
    const occupancyPct = Math.round((totalPax / Math.max(1, totalSeats)) * 100);

    const avgSafety = Math.round(
      fleet.reduce((s, b) => s + b.driverSafetyScore, 0) /
        Math.max(1, fleet.length)
    );
    const avgHealth = Math.round(
      fleet.reduce((s, b) => s + (b.healthScore ?? 85), 0) /
        Math.max(1, fleet.length)
    );
    const highRiskCount = fleet.filter(
      (b) => b.predictedFailureRisk === 'high' || b.serviceStatus === 'overdue'
    ).length;

    return {
      totalDistKm: Math.round(totalDistKm),
      avgKmPerL: avgKmPerL.toFixed(2),
      dieselLiters: Math.round(dieselLiters),
      dieselCostLkr,
      co2Kg,
      totalPax,
      occupancyPct,
      avgSafety,
      avgHealth,
      highRiskCount,
    };
  }, [fleet]);

  const provinceDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of fleet) {
      counts[b.province] = (counts[b.province] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [fleet]);

  const routeEfficiencyData = useMemo(() => {
    return routes.map((r) => {
      const onRoute = fleet.filter((b) => b.routeId === r.id);
      const avgKmL =
        onRoute.length > 0
          ? Number(
              (
                onRoute.reduce((s, b) => s + (b.kmPerLiter || r.avgKmPerLiter), 0) /
                onRoute.length
              ).toFixed(2)
            )
          : r.avgKmPerLiter;
      const avgSpeed =
        onRoute.length > 0
          ? Math.round(
              onRoute.reduce((s, b) => s + b.speedKmh, 0) / onRoute.length
            )
          : 52;
      return {
        route: `Rt ${r.routeNumber}`,
        kmPerL: avgKmL,
        avgSpeed,
        buses: onRoute.length,
      };
    });
  }, [routes, fleet]);

  const sortedByScore = useMemo(
    () => [...fleet].sort((a, b) => b.driverSafetyScore - a.driverSafetyScore),
    [fleet]
  );

  const filteredTwinFleet = useMemo(() => {
    const sorted = [...fleet].sort(
      (a, b) => (a.healthScore ?? 90) - (b.healthScore ?? 90)
    );
    if (riskFilter === 'all') return sorted;
    return sorted.filter((b) => (b.predictedFailureRisk || 'low') === riskFilter);
  }, [fleet, riskFilter]);

  const handleExportExecutiveCsv = () => {
    exportToCsv(
      'LAL-Enterprise-Fleet-Intelligence-Audit.csv',
      fleet.map((b) => ({
        Plate: b.numberPlate,
        Model: b.model,
        Driver: b.driverName,
        Route: `${b.routeNumber} (${b.startTown} -> ${b.endTown})`,
        Province: b.province,
        Status: b.status.toUpperCase(),
        SpeedKmh: b.speedKmh,
        DistanceTodayKm: b.distanceTodayKm,
        Occupancy: `${b.passengerCount ?? 0}/${b.seatCapacity ?? 54}`,
        FuelPct: `${b.fuelLevelPct}%`,
        EfficiencyKmPerL: b.kmPerLiter,
        SafetyScore: b.driverSafetyScore,
        DigitalTwinHealthPct: b.healthScore ?? 88,
        BrakePadLifePct: b.brakePadWearPct ?? 80,
        TireHealthPct: b.tireHealthPct ?? 85,
        OilLifePct: b.oilLifePct ?? 80,
        BatteryVoltage: `${b.batteryVoltage ?? 27.6}V`,
        FailureRisk: (b.predictedFailureRisk || 'low').toUpperCase(),
        ServiceStatus: b.serviceStatus.toUpperCase(),
      }))
    );
  };

  const handlePrintAuditReport = () => {
    window.print();
  };

  return (
    <div className="min-h-screen w-full bg-[#edf2f9] dark:bg-[#070c18] pt-24 pb-12 pl-24 pr-6 overflow-y-auto transition-colors duration-300">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Enterprise Header & Sub-Navigation */}
        <div className="rounded-[28px] lal-glass-panel p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-red-600" />
              Enterprise Intelligence, Digital Twin &amp; Safety Analytics
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Real-time LKR fuel economics, CO₂ emissions, J1939 mechanical digital-twin diagnostics, and driver behavior scorecards
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
              {(
                [
                  { id: 'executive', label: 'Executive KPIs', icon: TrendingUp },
                  {
                    id: 'digital_twin',
                    label: `Digital Twin (${kpis.highRiskCount})`,
                    icon: HeartPulse,
                  },
                  {
                    id: 'scorecards',
                    label: 'Driver Scorecards',
                    icon: ShieldCheck,
                  },
                  {
                    id: 'trips',
                    label: 'Trip Replay & Dispatch',
                    icon: History,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = subTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSubTab(item.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                      active
                        ? 'bg-gradient-to-r from-red-600 to-red-500 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportExecutiveCsv}
              className="px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-display font-bold flex items-center gap-1.5 shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handlePrintAuditReport}
              className="px-3.5 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-display font-bold flex items-center gap-1.5 shadow-sm border border-white/10"
            >
              <Printer className="w-4 h-4" />
              <span>Print Audit</span>
            </button>
          </div>
        </div>

        {/* SUB-TAB 1: EXECUTIVE ANALYTICS, LKR ECONOMICS & CO2 */}
        {subTab === 'executive' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-4 shadow-lg">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-red-500" />
                  Distance Today
                </span>
                <div className="text-2xl font-display font-black text-slate-900 dark:text-white mt-1">
                  {kpis.totalDistKm.toLocaleString()} km
                </div>
                <span className="text-[11px] text-slate-500">
                  Avg {kpis.avgKmPerL} km/L fleet economy
                </span>
              </div>

              <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-4 shadow-lg">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Fuel className="w-3.5 h-3.5 text-amber-500" />
                  Est. Diesel Spend
                </span>
                <div className="text-xl font-display font-black text-amber-600 dark:text-amber-400 mt-1">
                  LKR {(kpis.dieselCostLkr / 1000).toFixed(0)}k
                </div>
                <span className="text-[11px] text-slate-500">
                  {kpis.dieselLiters.toLocaleString()} L @ LKR 286/L
                </span>
              </div>

              <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-4 shadow-lg">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Leaf className="w-3.5 h-3.5 text-emerald-500" />
                  Carbon Footprint
                </span>
                <div className="text-2xl font-display font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {(kpis.co2Kg / 1000).toFixed(2)} t
                </div>
                <span className="text-[11px] text-slate-500">
                  {kpis.co2Kg.toLocaleString()} kg CO₂ today
                </span>
              </div>

              <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-4 shadow-lg">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-blue-500" />
                  Seat Load Factor
                </span>
                <div className="text-2xl font-display font-black text-blue-600 dark:text-blue-400 mt-1">
                  {kpis.occupancyPct}%
                </div>
                <span className="text-[11px] text-slate-500">
                  {kpis.totalPax.toLocaleString()} passengers onboard
                </span>
              </div>

              <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-4 shadow-lg">
                <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                  Avg Twin Health
                </span>
                <div className="text-2xl font-display font-black text-slate-900 dark:text-white mt-1">
                  {kpis.avgHealth}%
                </div>
                <span className="text-[11px] text-slate-500">
                  Safety index {kpis.avgSafety}/100
                </span>
              </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* 24h Utilization & Diesel Burn AreaChart */}
              <div className="lg:col-span-7 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                      Hourly Fleet Utilization (%) &amp; Diesel Burn (Liters)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Colombo, Kandy &amp; Southern Expressway peak commute profile
                    </p>
                  </div>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={HOURLY_UTILIZATION}>
                      <defs>
                        <linearGradient id="lalRedGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ef4444" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="lalBlueGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.38} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="hour" stroke="#64748b" fontSize={11} />
                      <YAxis stroke="#64748b" fontSize={11} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderRadius: '14px',
                          border: 'none',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="fuelLiters"
                        name="Diesel Burn (L/hr)"
                        stroke="#ef4444"
                        strokeWidth={2.5}
                        fill="url(#lalRedGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="activePct"
                        name="Fleet Active (%)"
                        stroke="#3b82f6"
                        strokeWidth={2.2}
                        fill="url(#lalBlueGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Provincial Distribution PieChart */}
              <div className="lg:col-span-5 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl flex flex-col justify-between">
                <div>
                  <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                    Live Fleet Distribution by Sri Lanka Province
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Active coach concentration across regional depots
                  </p>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={provinceDistribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {provinceDistribution.map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={PIE_COLORS[idx % PIE_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderRadius: '12px',
                          border: 'none',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap gap-2 text-[10.5px]">
                  {provinceDistribution.slice(0, 6).map((p, idx) => (
                    <span
                      key={p.name}
                      className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{
                          backgroundColor: PIE_COLORS[idx % PIE_COLORS.length],
                        }}
                      />
                      {p.name}: {p.value}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Highway Corridor Fuel Efficiency vs Average Speed BarChart */}
            <div className="rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl">
              <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white mb-3">
                Highway Corridor Comparison: Average Speed (km/h) vs Fuel Economy (km/L × 10)
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={routeEfficiencyData.map((r) => ({
                      ...r,
                      kmPerLScaled: Number((r.kmPerL * 10).toFixed(1)),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="route" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderRadius: '12px',
                        border: 'none',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="avgSpeed"
                      name="Avg Speed (km/h)"
                      fill="#ef4444"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="kmPerLScaled"
                      name="Fuel Economy (km/L × 10)"
                      fill="#10b981"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        {/* SUB-TAB 2: PREDICTIVE DIGITAL TWIN DIAGNOSTICS */}
        {subTab === 'digital_twin' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All Coaches (${fleet.length})` },
                    {
                      id: 'high',
                      label: `High Failure Risk (${
                        fleet.filter((b) => b.predictedFailureRisk === 'high')
                          .length
                      })`,
                    },
                    {
                      id: 'moderate',
                      label: `Moderate Wear (${
                        fleet.filter((b) => b.predictedFailureRisk === 'moderate')
                          .length
                      })`,
                    },
                    {
                      id: 'low',
                      label: `Optimal (${
                        fleet.filter(
                          (b) => (b.predictedFailureRisk || 'low') === 'low'
                        ).length
                      })`,
                    },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setRiskFilter(pill.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-display font-bold transition-all ${
                      riskFilter === pill.id
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'bg-white/85 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-white/90 dark:border-slate-700'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTwinFleet.slice(0, 24).map((bus) => {
                const health = bus.healthScore ?? 88;
                const risk = bus.predictedFailureRisk || 'low';
                return (
                  <div
                    key={bus.id}
                    className={`rounded-3xl p-5 backdrop-blur-xl border shadow-lg space-y-3.5 ${
                      risk === 'high'
                        ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-400/70'
                        : 'bg-white/88 dark:bg-slate-900/85 border-white/90 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-mono font-extrabold text-xs border border-slate-900">
                            {bus.numberPlate}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-display font-extrabold uppercase ${
                              risk === 'high'
                                ? 'bg-rose-600 text-white'
                                : risk === 'moderate'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {risk} risk
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {bus.model} · {bus.odometerKm.toLocaleString()} km
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-xl font-display font-black text-slate-900 dark:text-white leading-none">
                          {health}%
                        </div>
                        <div className="text-[10px] text-slate-400 font-bold">
                          Twin Health
                        </div>
                      </div>
                    </div>

                    {/* 4 Component Wear Bars */}
                    <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                      <div className="p-2.5 rounded-2xl bg-slate-100/85 dark:bg-slate-800/80 space-y-1">
                        <div className="flex items-center justify-between font-bold">
                          <span className="text-slate-500 flex items-center gap-1">
                            <Disc className="w-3.5 h-3.5 text-rose-500" />
                            Brake Pads
                          </span>
                          <span className="font-mono text-slate-900 dark:text-white">
                            {bus.brakePadWearPct ?? 80}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              (bus.brakePadWearPct ?? 80) < 35
                                ? 'bg-rose-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${bus.brakePadWearPct ?? 80}%` }}
                          />
                        </div>
                      </div>

                      <div className="p-2.5 rounded-2xl bg-slate-100/85 dark:bg-slate-800/80 space-y-1">
                        <div className="flex items-center justify-between font-bold">
                          <span className="text-slate-500 flex items-center gap-1">
                            <Droplets className="w-3.5 h-3.5 text-amber-500" />
                            Engine Oil
                          </span>
                          <span className="font-mono text-slate-900 dark:text-white">
                            {bus.oilLifePct ?? 75}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              (bus.oilLifePct ?? 75) < 25
                                ? 'bg-rose-500'
                                : 'bg-amber-500'
                            }`}
                            style={{ width: `${bus.oilLifePct ?? 75}%` }}
                          />
                        </div>
                      </div>

                      <div className="p-2.5 rounded-2xl bg-slate-100/85 dark:bg-slate-800/80 flex items-center justify-between">
                        <span className="text-slate-500 font-bold">Tire Tread</span>
                        <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {bus.tireHealthPct ?? 84}%
                        </span>
                      </div>

                      <div className="p-2.5 rounded-2xl bg-slate-100/85 dark:bg-slate-800/80 flex items-center justify-between">
                        <span className="text-slate-500 font-bold flex items-center gap-1">
                          <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
                          24V Bus
                        </span>
                        <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {bus.batteryVoltage ?? 27.6}V
                        </span>
                      </div>
                    </div>

                    {bus.dtcCodes && bus.dtcCodes.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {bus.dtcCodes.map((code) => (
                          <span
                            key={code}
                            className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 font-mono text-[10px] font-bold"
                          >
                            {code}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => completeWorkshopService(bus.id)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-display font-bold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Log Overhaul
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openStreetViewForBus(bus.id)}
                          className="p-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          title="Inspect Location in Google Street View"
                        >
                          <Globe2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            selectBus(bus.id, true);
                            setActiveMenuTab('map');
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <MapPin className="w-3 h-3" />
                          3D Map
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SUB-TAB 3: AUTOMATED DRIVER BEHAVIOR SCORECARDS */}
        {subTab === 'scorecards' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl">
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white mb-3">
                  Weekly Driver Safety Score by Coach (0–100)
                </h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={fleet.slice(0, 10).map((b) => ({
                        plate: b.numberPlate,
                        score: b.driverSafetyScore,
                      }))}
                    >
                      <XAxis dataKey="plate" stroke="#64748b" fontSize={10} />
                      <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderRadius: '12px',
                          border: 'none',
                          color: '#fff',
                        }}
                      />
                      <Bar
                        dataKey="score"
                        name="Safety Score"
                        fill="#ef4444"
                        radius={[8, 8, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl flex flex-col justify-between space-y-4">
                <div>
                  <span className="px-3 py-1 rounded-full bg-red-500/10 text-red-600 text-xs font-bold inline-flex items-center gap-1.5">
                    <Mountain className="w-3.5 h-3.5" />
                    Hill-Country Corridor Monitoring
                  </span>
                  <h3 className="text-base font-display font-extrabold text-slate-900 dark:text-white mt-2">
                    A1 Kadugannawa Pass &amp; A5 Nuwara Eliya
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    CAN-Bus accelerometer &amp; brake-line sensors deduct points when deceleration exceeds 0.45G on hairpin descents or idling exceeds 15 minutes.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-3 rounded-2xl bg-emerald-500/10">
                    <div className="text-lg font-display font-extrabold text-emerald-600">
                      90–100
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      Gold Operator
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-amber-500/10">
                    <div className="text-lg font-display font-extrabold text-amber-600">
                      75–89
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      Standard
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-rose-500/10">
                    <div className="text-lg font-display font-extrabold text-rose-600">
                      &lt; 75
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      Coaching Req.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sortedByScore.slice(0, 24).map((bus) => {
                const score = bus.driverSafetyScore;
                const badgeColor =
                  score >= 88
                    ? 'bg-emerald-500 text-white'
                    : score >= 75
                      ? 'bg-amber-500 text-white'
                      : 'bg-rose-600 text-white';

                return (
                  <div
                    key={bus.id}
                    className="rounded-3xl bg-white/85 dark:bg-slate-900/80 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-lg space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                          {bus.driverName}
                        </div>
                        <div className="text-xs text-slate-500">
                          Bus{' '}
                          <strong className="font-mono text-slate-800 dark:text-slate-200">
                            {bus.numberPlate}
                          </strong>{' '}
                          · {bus.startTown} → {bus.endTown}
                        </div>
                      </div>

                      <div
                        className={`w-12 h-12 rounded-2xl font-display font-black text-base flex flex-col items-center justify-center shadow-md ${badgeColor}`}
                      >
                        <span>{score}</span>
                        <span className="text-[8px] uppercase opacity-85">
                          /100
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-[11px] pt-1">
                      <div className="p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mx-auto mb-0.5" />
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {bus.overspeedCountWeek}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Overspeeds
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800">
                        <Mountain className="w-3.5 h-3.5 text-red-500 mx-auto mb-0.5" />
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {bus.harshBrakingCountWeek}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Harsh Brakes
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-100/80 dark:bg-slate-800">
                        <Clock className="w-3.5 h-3.5 text-blue-500 mx-auto mb-0.5" />
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {bus.excessiveIdleMinsWeek}m
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Excess Idle
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => recordHarshBrakingEvent(bus.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Zap className="w-3 h-3" />
                          Log Brake
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            sendDispatchMessage(
                              bus.id,
                              'Safety Coaching: Maintain gentle braking on hill curves.',
                              'advisory'
                            )
                          }
                          className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Send Coaching Dispatch"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          selectBus(bus.id, true);
                          setActiveMenuTab('map');
                        }}
                        className="text-xs font-bold text-red-600 hover:underline"
                      >
                        View on Map →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SUB-TAB 4: TRIP REPLAY LEDGER & DISPATCH AUDIT */}
        {subTab === 'trips' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 overflow-hidden shadow-xl">
              <div className="p-5 border-b border-slate-200/70 dark:border-slate-800">
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Recorded Highway Trips &amp; 3D Route Replay Ledger
                </h3>
                <p className="text-[11px] text-slate-500">
                  Launch historical 3D coach telemetry playback along exact OSRM road polylines
                </p>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-800 text-[10.5px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Coach</th>
                    <th className="py-3 px-3">Highway Route</th>
                    <th className="py-3 px-3">Distance / Speed</th>
                    <th className="py-3 px-4 text-right">3D Replay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                  {trips.map((tr) => (
                    <tr
                      key={tr.id}
                      className="hover:bg-white/60 dark:hover:bg-slate-800/50"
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
                          onClick={() => startBusPlayback(tr.busId)}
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

            <div className="lg:col-span-5 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl space-y-3">
              <div>
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Control Room Cab Dispatch Audit
                </h3>
                <p className="text-[11px] text-slate-500">
                  Recent two-way advisories transmitted to coach terminals
                </p>
              </div>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto no-scrollbar">
                {dispatchMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-white/10 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-slate-900 dark:text-white">
                        {msg.numberPlate} · {msg.driverName}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatColomboTime(msg.timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      &ldquo;{msg.message}&rdquo;
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                      <span>By {msg.sender}</span>
                      <span className="uppercase font-bold text-emerald-600 dark:text-emerald-400">
                        {msg.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
