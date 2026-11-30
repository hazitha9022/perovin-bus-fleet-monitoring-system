import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BellRing,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useBusStore } from '../../store/useBusStore';

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast, selectBus, setActiveMenuTab } = useBusStore();

  useEffect(() => {
    if (toasts.length === 0) return;
    const latest = toasts[0];
    const timer = setTimeout(() => {
      dismissToast(latest.id);
    }, 6000);
    return () => clearTimeout(timer);
  }, [toasts, dismissToast]);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-[88px] lg:bottom-[96px] left-3 lg:left-[84px] z-[600] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-1.5rem)] lg:w-[calc(100vw-6.5rem)] pointer-events-none"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => {
          const isCrit = toast.type === 'critical';
          const isWarn = toast.type === 'warning';
          const isSucc = toast.type === 'success';

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.94 }}
              transition={{ type: 'spring', damping: 25, stiffness: 340 }}
              onClick={() => {
                if (toast.busId) {
                  selectBus(toast.busId, true);
                  setActiveMenuTab('map');
                }
              }}
              className={`relative overflow-hidden pointer-events-auto p-3.5 rounded-2xl backdrop-blur-2xl border shadow-[0_18px_40px_rgba(0,0,0,0.4)] flex items-start gap-3 cursor-pointer ${
                isCrit
                  ? 'bg-rose-950/92 text-white border-rose-500/60'
                  : isWarn
                    ? 'bg-amber-950/92 text-white border-amber-500/60'
                    : isSucc
                      ? 'bg-emerald-950/92 text-white border-emerald-500/60'
                      : 'bg-slate-900/92 text-white border-sky-500/50'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 shadow-sm ${
                  isCrit
                    ? 'bg-rose-500 text-white'
                    : isWarn
                      ? 'bg-amber-500 text-slate-950'
                      : isSucc
                        ? 'bg-emerald-500 text-white'
                        : 'bg-sky-500 text-white'
                }`}
              >
                {isCrit ? (
                  <ShieldAlert className="w-4 h-4" />
                ) : isWarn ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : isSucc ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <BellRing className="w-4 h-4" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-xs font-display font-extrabold leading-snug">
                  {toast.title}
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                  {toast.message}
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissToast(toast.id);
                }}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {/* Bottom Auto-Dismiss Progress Indicator */}
              <span
                className={`absolute bottom-0 inset-x-0 h-[2.5px] lal-toast-progress ${
                  isCrit
                    ? 'bg-rose-400'
                    : isWarn
                      ? 'bg-amber-400'
                      : isSucc
                        ? 'bg-emerald-400'
                        : 'bg-sky-400'
                }`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
