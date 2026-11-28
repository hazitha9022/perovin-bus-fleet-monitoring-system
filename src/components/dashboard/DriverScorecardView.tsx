import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Clock,
  Mountain,
  Zap,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { useBusStore } from '../../store/useBusStore';

export const DriverScorecardView: React.FC = () => {
  const { buses, recordHarshBrakingEvent, selectBus, setActiveMenuTab } =
    useBusStore();

  const sortedByScore = [...buses].sort(
    (a, b) => b.driverSafetyScore - a.driverSafetyScore
  );

  const chartData = buses.slice(0, 8).map((b) => ({
    plate: b.numberPlate,
    score: b.driverSafetyScore,
    kmPerL: b.kmPerLiter,
    braking: b.harshBrakingCountWeek,
  }));

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#dce9f9] via-[#e8f1fc] to-[#cfe2f7] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pt-24 pb-10 pl-24 pr-6 overflow-y-auto">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="rounded-[28px] bg-white/80 dark:bg-slate-900/80 backdrop-blur-2xl border border-white/90 dark:border-slate-700/80 p-5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-red-600" />
              Automated Driver Behavior Scorecards (0–100)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Weekly safety score calculated from overspeed count, hill-country
              harsh braking (A1 Kadugannawa / A5 Nuwara Eliya), and excessive
              idling.
            </p>
          </div>
        </div>

        {/* Chart + Hill-Country Telemetry Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-3xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-white/90 dark:border-slate-800 p-5 shadow-xl">
            <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white mb-3">
              Weekly Driver Safety Score by Bus (0–100)
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="plate" stroke="#64748b" fontSize={11} />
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
                A1 Kadugannawa Pass & A5 Nuwara Eliya
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                CAN-Bus accelerometer & brake-line sensors automatically deduct
                points when deceleration exceeds 0.45G on steep hairpin
                descents or when engine idling exceeds 15 minutes.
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

        {/* Driver Scorecard Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedByScore.map((bus) => {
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
                    <div className="text-[10px] text-slate-400">Overspeeds</div>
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
                  <button
                    type="button"
                    onClick={() => recordHarshBrakingEvent(bus.id)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-400 text-[11px] font-bold flex items-center gap-1"
                  >
                    <Zap className="w-3 h-3" />
                    Log Hill Harsh Brake
                  </button>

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
    </div>
  );
};
