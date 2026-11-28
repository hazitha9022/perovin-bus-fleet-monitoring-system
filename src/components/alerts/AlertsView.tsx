import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Bell,
  AlertTriangle,
  WifiOff,
  MapPin,
  CheckCircle2,
  Fuel,
  Wrench,
  Mountain,
  Volume2,
  VolumeX,
  Globe2,
  CheckCheck,
} from 'lucide-react';
import { useBusStore } from '../../store/useBusStore';
import { formatColomboTime } from '../../utils/geo';
import type { AlertType } from '../../types/bustrack';

function alertIconFor(type: AlertType) {
  switch (type) {
    case 'fuel_theft':
      return <Fuel className="w-4 h-4 text-rose-500 shrink-0" />;
    case 'service_due':
      return <Wrench className="w-4 h-4 text-amber-500 shrink-0" />;
    case 'harsh_braking':
      return <Mountain className="w-4 h-4 text-orange-500 shrink-0" />;
    case 'device_offline':
      return <WifiOff className="w-4 h-4 text-rose-500 shrink-0" />;
    case 'overspeed':
      return <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />;
    default:
      return <MapPin className="w-4 h-4 text-blue-500 shrink-0" />;
  }
}

export const AlertsDrawer: React.FC = () => {
  const {
    alerts,
    showAlertsDrawer,
    alertSoundEnabled,
    setShowAlertsDrawer,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    toggleAlertSound,
    triggerDemoAlert,
    selectBus,
    setActiveMenuTab,
    openStreetViewForBus,
  } = useBusStore();

  const [filter, setFilter] = useState<'all' | 'unread' | 'critical'>('all');

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === 'unread') return !a.acknowledged;
      if (filter === 'critical') return a.severity === 'critical';
      return true;
    });
  }, [alerts, filter]);

  if (!showAlertsDrawer) return null;

  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  return (
    <AnimatePresence>
      <div
        onClick={() => setShowAlertsDrawer(false)}
        className="fixed inset-0 z-[550] flex justify-end bg-slate-950/45 backdrop-blur-sm select-none"
      >
        <motion.div
          initial={{ x: 380 }}
          animate={{ x: 0 }}
          exit={{ x: 380 }}
          transition={{ type: 'spring', damping: 28, stiffness: 300 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
        >
          <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Bell className="w-5 h-5 text-red-600" />
              <div>
                <h2 className="text-base font-display font-extrabold text-slate-900 dark:text-white">
                  LAL Incident &amp; Telemetry Alerts
                </h2>
                <p className="text-[11px] text-slate-500">
                  {unreadCount} unread · Fuel Theft, 10k Service, Hill Brake &amp; Speed
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleAlertSound}
                title={
                  alertSoundEnabled
                    ? 'Control Room Audio Chime ON'
                    : 'Control Room Audio Chime Muted'
                }
                className={`p-2 rounded-xl border text-xs ${
                  alertSoundEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-400'
                }`}
              >
                {alertSoundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowAlertsDrawer(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter & Bulk Clear Bar */}
          <div className="px-5 py-2.5 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: `All (${alerts.length})` },
                  { id: 'unread', label: `Unread (${unreadCount})` },
                  { id: 'critical', label: 'Critical' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`px-2.5 py-1 rounded-lg font-display font-bold text-[11px] ${
                    filter === t.id
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={acknowledgeAllAlerts}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-display font-bold text-[11px] inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Clear All
              </button>
            )}
          </div>

          {/* Simulate Test Alert Bar */}
          <div className="px-5 py-2 border-b border-slate-200/70 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[10.5px]">
            <span className="text-slate-400 font-bold shrink-0">Simulate:</span>
            <button
              type="button"
              onClick={() => triggerDemoAlert('fuel_theft')}
              className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-600 font-bold whitespace-nowrap"
            >
              + Fuel Theft
            </button>
            <button
              type="button"
              onClick={() => triggerDemoAlert('overspeed')}
              className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-600 font-bold whitespace-nowrap"
            >
              + Overspeed
            </button>
            <button
              type="button"
              onClick={() => triggerDemoAlert('harsh_braking')}
              className="px-2 py-1 rounded-lg bg-orange-500/15 text-orange-600 font-bold whitespace-nowrap"
            >
              + Hill Brake
            </button>
            <button
              type="button"
              onClick={() => triggerDemoAlert('device_offline')}
              className="px-2 py-1 rounded-lg bg-slate-500/15 text-slate-600 dark:text-slate-300 font-bold whitespace-nowrap"
            >
              + Offline
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
            {filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-3.5 rounded-2xl border transition-all ${
                  alert.acknowledged
                    ? 'bg-slate-50/70 dark:bg-slate-800/30 border-slate-200/60 dark:border-slate-800 opacity-60'
                    : alert.severity === 'critical'
                      ? 'bg-rose-500/10 border-rose-500/40'
                      : 'bg-amber-500/10 border-amber-500/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {alertIconFor(alert.type)}
                    <span className="text-xs font-display font-extrabold text-slate-900 dark:text-white">
                      {alert.title}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {formatColomboTime(alert.timestamp)}
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {alert.message}
                </p>

                <div className="mt-2.5 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      openStreetViewForBus(alert.busId);
                      setShowAlertsDrawer(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Globe2 className="w-3 h-3" />
                    Street View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      selectBus(alert.busId, true);
                      setActiveMenuTab('map');
                      setShowAlertsDrawer(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold"
                  >
                    Locate Bus
                  </button>
                  {!alert.acknowledged && (
                    <button
                      type="button"
                      onClick={() => acknowledgeAlert(alert.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
