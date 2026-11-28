import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ShieldCheck,
  Lock,
  Building2,
  Bus as BusIcon,
  LogOut,
  UserCheck,
} from 'lucide-react';
import { useBusStore } from '../../store/useBusStore';
import { DEMO_USERS } from '../../data/seedData';

export const PassengerShareModal: React.FC = () => {
  const {
    buses,
    currentUser,
    shareModalBusId,
    closeShareModal,
    loginWithUser,
    logout,
  } = useBusStore();

  if (!shareModalBusId) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[580] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="w-full max-w-lg rounded-[32px] bg-white/95 dark:bg-[#0b1324]/95 backdrop-blur-2xl border border-white/90 dark:border-white/15 p-6 shadow-2xl space-y-5"
        >
          {/* Header: Restricted Corporate Portal */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 p-1.5 flex items-center justify-center shadow-md shrink-0">
                <img
                  src="/ashok-leyland-logo.png"
                  alt="Ashok Leyland Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-600 dark:text-red-400 text-[10.5px] font-display font-extrabold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Restricted Corporate System
                </span>
                <h2 className="text-lg font-display font-extrabold text-slate-900 dark:text-white mt-1">
                  Lanka Ashok Leyland PLC — Internal Portal
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={closeShareModal}
              aria-label="Close corporate access modal"
              className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-100/90 dark:bg-slate-800/70 p-3.5 rounded-2xl border border-slate-200/80 dark:border-white/10">
            This live bus monitoring and CAN-Bus telemetry application is
            restricted exclusively to authorized{' '}
            <strong>Lanka Ashok Leyland Company</strong> personnel. Public or
            passenger access is strictly disabled.
          </p>

          {/* Corporate Fleet Scope & Security Status */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131f38]/85 border border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                <BusIcon className="w-4 h-4 text-red-500" />
                <span>Authorized Leyland Fleet</span>
              </div>
              <div className="text-xl font-display font-black text-slate-900 dark:text-white mt-1">
                {buses.length} Buses
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Sri Lanka Island-Wide GPS & CAN-Bus
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131f38]/85 border border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>Access Level</span>
              </div>
              <div className="text-sm font-display font-black text-emerald-600 dark:text-emerald-400 mt-1.5">
                Company Staff Only
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                No Public / Passenger Access
              </div>
            </div>
          </div>

          {/* Active Authorized Staff Member Switcher */}
          <div className="space-y-2">
            <div className="text-[11px] font-display font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              <span>Authorized Lanka Ashok Leyland Staff Session</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {DEMO_USERS.map((u) => {
                const isCurrent = currentUser?.id === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => loginWithUser(u.id)}
                    className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                      isCurrent
                        ? 'bg-red-500/10 border-red-500/60 text-slate-900 dark:text-white'
                        : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <UserCheck
                        className={`w-4 h-4 ${
                          isCurrent ? 'text-red-500' : 'text-slate-400'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-display font-bold">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {u.email} · {u.phone}
                        </div>
                      </div>
                    </div>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lock Corporate Terminal Button */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              onClick={closeShareModal}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-display font-bold"
            >
              Continue Monitoring
            </button>
            <button
              type="button"
              onClick={() => {
                closeShareModal();
                logout();
              }}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center gap-1.5 shadow-lg shadow-red-600/25"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock Corporate Terminal</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
