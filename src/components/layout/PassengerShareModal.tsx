import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldCheck, Lock, LogOut } from 'lucide-react';
import { useBusStore } from '../../store/useBusStore';

export const PassengerShareModal: React.FC = () => {
  const { currentUser, shareModalBusId, closeShareModal, logout } =
    useBusStore();

  useEffect(() => {
    if (!shareModalBusId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeShareModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shareModalBusId, closeShareModal]);

  return (
    <AnimatePresence>
      {shareModalBusId && (
        <motion.div
          key="corporate-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={closeShareModal}
          className="fixed inset-0 z-[580] flex items-end sm:items-center justify-center p-2.5 sm:p-4 bg-slate-950/65 backdrop-blur-md overflow-y-auto"
        >
          <motion.div
            key="corporate-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Lanka Ashok Leyland PLC"
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] sm:max-w-[390px] max-h-[90dvh] overflow-y-auto scroll-touch no-scrollbar rounded-[28px] sm:rounded-[32px] bg-white/95 dark:bg-[#0b1324]/95 backdrop-blur-2xl border border-white/90 dark:border-white/15 shadow-2xl my-auto"
          >
            {/* Top Vector Hero Banner */}
            <div className="relative h-40 sm:h-44 w-full overflow-hidden bg-gradient-to-br from-[#081226] via-[#101c34] to-[#3a0d18] select-none pt-5">
              <img
                src="/fleet-bus-motion.svg"
                alt="Live fleet bus tracking illustration"
                className="w-full h-full object-contain object-center pointer-events-none"
              />

              {/* Top Banner Controls */}
              <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-4">
                <span className="px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-md border border-white/15 text-rose-100 text-[10px] font-display font-extrabold inline-flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-rose-300 shrink-0" />
                  <span>Restricted Corporate System</span>
                </span>
                <button
                  type="button"
                  onClick={closeShareModal}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center shrink-0 tap-target transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body Content */}
            <div className="relative px-5 pt-0 pb-5 sm:px-6 sm:pb-6 space-y-4">
              {/* Overlapping Logo Badge + Title */}
              <div className="flex items-end gap-3 -mt-6 relative z-10">
                <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 p-2 flex items-center justify-center shadow-lg ring-4 ring-white dark:ring-[#0b1324] shrink-0">
                  <img
                    src="/ashok-leyland-logo.png"
                    alt="Ashok Leyland Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="pt-7 min-w-0">
                  <h2 className="text-base sm:text-lg font-display font-extrabold text-slate-900 dark:text-white leading-tight">
                    Lanka Ashok Leyland PLC
                  </h2>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Live GPS tracking and 4-channel CCTV monitoring reserved
                exclusively for <strong>Lanka Ashok Leyland</strong> staff.
                Public or passenger access is disabled.
              </p>

              {/* Full-Width Access Status Card */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131f38]/85 border border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Access Level</span>
                  </div>
                  <div className="text-sm font-display font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                    Company Staff Only
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {currentUser?.email
                      ? `Signed in: ${currentUser.email}`
                      : 'No Public / Passenger Access'}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10.5px] font-bold shrink-0">
                  Active
                </span>
              </div>

              {/* Action Buttons */}
              <div className="pt-1 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    closeShareModal();
                    logout();
                  }}
                  className="w-full px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-red-600/25 tap-target transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
                <button
                  type="button"
                  onClick={closeShareModal}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-display font-bold text-center tap-target transition-colors"
                >
                  Continue Monitoring
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
