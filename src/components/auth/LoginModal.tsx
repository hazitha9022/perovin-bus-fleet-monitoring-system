import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Mail,
  Lock,
  ArrowRight,
  AlertTriangle,
  Eye,
  EyeOff,
  Globe2,
  Cpu,
  ShieldCheck,
  Radio,
  Sparkles,
  KeyRound,
} from 'lucide-react';
import { DEMO_USERS } from '../../data/seedData';
import { useBusStore } from '../../store/useBusStore';
import { useHardwareStore } from '../../store/useHardwareStore';

export const LoginScreen: React.FC = () => {
  const { loginWithUser, loginWithCredentials, authError } = useBusStore();
  const { systemMode, refreshMode } = useHardwareStore();
  const [identifier, setIdentifier] = useState('fleet@ashokleyland.lk');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void refreshMode().catch(() => {});
  }, [refreshMode]);

  const handleAutoFillAdmin = () => {
    setIdentifier('fleet@ashokleyland.lk');
    setPassword('LalAdmin@2026');
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#edf2f9] dark:bg-[#070c18] relative overflow-x-hidden flex items-center justify-center p-3 sm:p-6 select-none transition-colors duration-300">

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-5xl rounded-[28px] sm:rounded-[36px] lal-glass-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12 relative z-10"
      >
        {/* Left Cinematic 3D Coach & Telemetry Showcase Column */}
        <div className="lg:col-span-7 relative bg-gradient-to-br from-slate-950 via-[#0b1528] to-[#130912] text-white p-5 sm:p-9 flex flex-col justify-between overflow-hidden">
          <div className="pointer-events-none absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_70%_30%,rgba(239,68,68,0.42),transparent_60%)]" />

          {/* Brand Top Strip */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white p-1.5 shadow-lg flex items-center justify-center shrink-0">
                <img
                  src="/ashok-leyland-logo.png"
                  alt="Lanka Ashok Leyland"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="font-display font-extrabold text-base tracking-tight">
                  Lanka Ashok Leyland PLC
                </div>
                <div className="text-[11px] text-slate-400 font-medium">
                  Sri Lanka National Fleet Command Center
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10.5px] font-display font-extrabold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              SLST TELEMETRY ONLINE
            </span>
          </div>

          {/* 3D Coach Studio Hero Card */}
          <div className="relative z-10 my-6 rounded-[26px] overflow-hidden border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.65)] group">
            <img
              src="/lal-3d-coach-dark.jpg"
              alt="3D Lanka Ashok Leyland Coach"
              className="w-full h-52 sm:h-60 object-cover object-center group-hover:scale-[1.03] transition-transform duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />

            <div className="absolute bottom-3.5 left-4 right-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <span className="px-2.5 py-0.5 rounded-md lal-plate-badge font-mono font-black text-[11px]">
                  WP ND-3302
                </span>
                <div className="text-sm sm:text-base font-display font-extrabold text-white mt-1">
                  Real-Time 3D WebGL Highway Digital Twin
                </div>
              </div>
              <div className="px-2.5 py-1 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-[10.5px] font-mono font-bold text-amber-300">
                60 FPS · OSRM Road-Snapped
              </div>
            </div>
          </div>

          {/* 4 Capability Pills */}
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              {
                icon: Radio,
                title: '100 Coaches',
                sub: '9 SL Provinces',
                color: 'text-red-400',
              },
              {
                icon: Globe2,
                title: 'Google Earth',
                sub: '& 360° Street View',
                color: 'text-amber-400',
              },
              {
                icon: Cpu,
                title: '4-CH MDVR',
                sub: 'WebRTC / HLS CCTV',
                color: 'text-sky-400',
              },
              {
                icon: Sparkles,
                title: 'Wi-Fi GPS',
                sub: 'CAN-Bus Health',
                color: 'text-emerald-400',
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="p-3 rounded-2xl bg-white/[0.06] backdrop-blur-md border border-white/10"
                >
                  <Icon className={`w-4 h-4 ${feat.color} mb-1.5`} />
                  <div className="text-xs font-display font-extrabold text-white">
                    {feat.title}
                  </div>
                  <div className="text-[10px] text-slate-400">{feat.sub}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Corporate Authentication Column */}
        <div className="lg:col-span-5 p-5 sm:p-9 flex flex-col justify-between bg-white/70 dark:bg-[#091224]/85">
          <div className="space-y-5">
            {/* Access Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-red-500/12 border border-red-500/25 text-red-600 dark:text-red-400 text-[10px] font-display font-extrabold inline-flex items-center gap-1 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5" />
                STAFF ACCESS ONLY
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-display font-extrabold border whitespace-nowrap ${
                  systemMode === 'real_hardware'
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300'
                }`}
              >
                {systemMode === 'real_hardware'
                  ? 'REAL HARDWARE MODE'
                  : 'DEMO SIMULATION'}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-display font-black text-slate-900 dark:text-white tracking-tight">
                Control Room Sign In
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Authenticate with your Lanka Ashok Leyland corporate credentials to access live GPS, CAN-Bus fuel telemetry, and 4-CH CCTV.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSubmitting(true);
                void loginWithCredentials(identifier, password).finally(() =>
                  setSubmitting(false)
                );
              }}
              className="space-y-4"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-display font-bold text-slate-700 dark:text-slate-300">
                    Corporate Email or Mobile (+94)
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoFillAdmin}
                    className="text-[10.5px] font-display font-extrabold text-red-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                  >
                    <KeyRound className="w-3 h-3" />
                    Auto-fill Admin
                  </button>
                </div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-display font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Corporate Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    placeholder="Enter corporate password"
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-11 py-3 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40 focus:border-red-500 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    {showPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-red-600 via-red-500 to-rose-600 hover:from-red-500 hover:to-red-600 disabled:opacity-60 text-white font-display font-extrabold text-sm shadow-[0_12px_28px_rgba(239,68,68,0.35)] flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
              >
                <span>
                  {submitting
                    ? 'Verifying Corporate Session…'
                    : 'Open Live Fleet Command Map'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {systemMode === 'demo' ? (
            <div className="pt-5 mt-5 border-t border-slate-200/80 dark:border-white/10 space-y-2.5">
              <div className="text-[10.5px] font-display font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                1-Click Corporate Staff Session (Demo Mode)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DEMO_USERS.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => void loginWithUser(u.id)}
                    className="p-2.5 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-red-500/10 dark:hover:bg-red-500/15 border border-slate-200/80 dark:border-white/10 hover:border-red-400/50 text-left transition-all"
                  >
                    <div className="text-xs font-display font-extrabold text-slate-900 dark:text-white truncate">
                      {u.name.split(' (')[0]}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {u.role === 'fleet_admin'
                        ? 'Fleet Director'
                        : 'Control Room'}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="pt-4 mt-5 border-t border-slate-200/80 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
              <span>PEROVIN TLS Hardware Gate</span>
              <span className="font-mono">v2.4 Enterprise</span>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
