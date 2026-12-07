import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Copy,
  Cpu,
  History,
  KeyRound,
  Link2,
  MapPin,
  Plus,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useHardwareStore } from '../../store/useHardwareStore';
import { useBusStore } from '../../store/useBusStore';
import type {
  GpsNetworkType,
  GpsProtocolAdapterId,
  MdvrProtocolType,
  RegisteredVehicleRecord,
} from '../../types/hardware';
import { formatColomboTime } from '../../utils/geo';

function GpsStatusPill({
  status,
}: {
  status: 'connected' | 'offline' | 'signal_weak' | 'no_gps_fix' | 'unassigned';
}) {
  const styles: Record<string, string> = {
    connected:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    signal_weak:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    no_gps_fix:
      'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
    offline: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    unassigned: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/20',
  };
  const labels: Record<string, string> = {
    connected: 'Connected',
    signal_weak: 'GPS Signal Weak',
    no_gps_fix: 'No GPS Fix',
    offline: 'Offline',
    unassigned: 'Not Assigned',
  };
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border inline-flex items-center gap-1 ${
        styles[status] || styles.offline
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === 'connected'
            ? 'bg-emerald-500 animate-pulse'
            : status === 'signal_weak'
              ? 'bg-amber-500'
              : status === 'offline'
                ? 'bg-rose-500'
                : 'bg-slate-400'
        }`}
      />
      {labels[status] || status}
    </span>
  );
}

function MdvrStatusPill({
  status,
}: {
  status: 'connected' | 'disconnected' | 'reconnecting' | 'unassigned';
}) {
  const cls =
    status === 'connected'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : status === 'reconnecting'
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : status === 'unassigned'
          ? 'bg-slate-500/15 text-slate-500 border-slate-500/20'
          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${cls}`}>
      {status === 'connected'
        ? 'Connected'
        : status === 'reconnecting'
          ? 'Reconnecting'
          : status === 'unassigned'
            ? 'Not Assigned'
            : 'Disconnected'}
    </span>
  );
}

export const HardwareView: React.FC = () => {
  const {
    systemMode,
    overview,
    vehicles,
    gpsDevices,
    mdvrDevices,
    assignments,
    events,
    cctvAccessLogs,
    lastCreatedGpsSecret,
    provisionConfig,
    refreshAll,
    refreshLogs,
    fetchProvisionConfig,
    switchSystemMode,
    registerVehicle,
    deleteVehicle,
    registerGpsDevice,
    rotateGpsSecret,
    testGpsDevice,
    claimGpsDevice,
    registerMdvrDevice,
    updateMdvrChannels,
    testMdvrChannel,
    assignDevice,
    unassignDevice,
    setCctvModalVehicleId,
    clearCreatedGpsSecret,
  } = useHardwareStore();

  const {
    currentUser,
    routes,
    addToast,
    selectBus,
    setActiveMenuTab,
  } = useBusStore();

  const isAdmin = currentUser?.role === 'fleet_admin';
  const [subTab, setSubTab] = useState<'overview' | 'registry' | 'logs'>(
    'overview'
  );
  const [formError, setFormError] = useState<string | null>(null);

  // Forms: Physical Vehicle
  const [vehCode, setVehCode] = useState('BUS-001');
  const [vehPlate, setVehPlate] = useState('');
  const [vehModel, setVehModel] = useState('LAL Viking 54-Seater');
  const [vehRouteId, setVehRouteId] = useState(routes[0]?.id || 'route-01');

  // Forms: GPS Module (Wi-Fi Default for ESP32 / NEO-6M / Coach Wi-Fi Modules)
  const [gpsNetworkType, setGpsNetworkType] = useState<GpsNetworkType>('wifi');
  const [gpsImei, setGpsImei] = useState('');
  const [gpsMfg, setGpsMfg] = useState('ESP32 + u-blox');
  const [gpsModel, setGpsModel] = useState('NEO-6M Wi-Fi');
  const [gpsProtocol, setGpsProtocol] =
    useState<GpsProtocolAdapterId>('wifi_http_json');
  const [gpsWifiSsid, setGpsWifiSsid] = useState('Coach-WiFi-2.4G');
  const [gpsLocalIp, setGpsLocalIp] = useState('');
  const [gpsSim, setGpsSim] = useState('+94 77 ');
  const [showGpsAdvanced, setShowGpsAdvanced] = useState(false);

  // Forms: MDVR
  const [mdvrCode, setMdvrCode] = useState('');
  const [mdvrMfg, setMdvrMfg] = useState('Hikvision / Streamax');
  const [mdvrModel, setMdvrModel] = useState('4CH-4G-MDVR');
  const [mdvrProtocol, setMdvrProtocol] = useState<MdvrProtocolType>('rtsp');
  const [mdvrHost, setMdvrHost] = useState('');
  const [mdvrPort, setMdvrPort] = useState('554');
  const [mdvrUser, setMdvrUser] = useState('');
  const [mdvrPass, setMdvrPass] = useState('');
  const [showMdvrAdvanced, setShowMdvrAdvanced] = useState(false);

  // Forms: Atomic Assignment
  const [assignVehicleId, setAssignVehicleId] = useState('');
  const [assignType, setAssignType] = useState<'gps' | 'mdvr'>('gps');
  const [assignDeviceId, setAssignDeviceId] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);

  // Forms: Zero-Touch Plug & Claim drafts per unassigned GPS module
  const [claimDrafts, setClaimDrafts] = useState<
    Record<
      string,
      {
        mode: 'new' | 'existing';
        vehicleId: string;
        vehicleCode: string;
        registrationNumber: string;
        routeId: string;
        replaceExisting: boolean;
      }
    >
  >({});

  // Channel label editor
  const [editingMdvrId, setEditingMdvrId] = useState<string | null>(null);
  const [channelDrafts, setChannelDrafts] = useState<
    Array<{
      channelNumber: 1 | 2 | 3 | 4;
      label: string;
      streamPath: string;
      enabled: boolean;
    }>
  >([]);

  useEffect(() => {
    void refreshAll();
    void refreshLogs();
    if (isAdmin) {
      void fetchProvisionConfig();
    }
  }, [refreshAll, refreshLogs, fetchProvisionConfig, isAdmin]);

  const unassignedGpsDevices = gpsDevices.filter((g) => !g.assignedVehicleId);

  const handleAction = async (fn: () => Promise<void>) => {
    setFormError(null);
    try {
      await fn();
    } catch (err) {
      const msg = (err as Error).message;
      setFormError(msg);
      addToast({ title: 'Hardware Operation Error', message: msg, type: 'critical' });
    }
  };

  const handleLocateVehicle = (v: RegisteredVehicleRecord) => {
    if (systemMode !== 'real_hardware') {
      addToast({
        title: 'Switch to Live Tracking',
        message: 'Live bus locations appear on the map when Live Tracking mode is active.',
        type: 'warning',
      });
      return;
    }
    if (!v.latestPosition) {
      addToast({
        title: `Waiting for GPS Location (${v.vehicleCode})`,
        message: 'This GPS tracker has not sent a location yet.',
        type: 'warning',
      });
      return;
    }
    selectBus(v.id, true);
    setActiveMenuTab('map');
  };

  return (
    <div className="min-h-screen w-full bg-[#edf2f9] dark:bg-[#070c18] pt-[118px] md:pt-[134px] lg:pt-24 pb-8 lg:pb-12 pl-4 md:pl-6 lg:pl-24 pr-4 md:pr-6 overflow-x-hidden overflow-y-auto transition-colors duration-300">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Mode Control & Header */}
        <div className="rounded-[28px] lal-glass-panel p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-red-600/12 border border-red-500/30 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <Cpu className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-display font-extrabold text-slate-900 dark:text-white">
                  Live Bus Trackers &amp; 4-Camera CCTV
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-display font-extrabold border ${
                    systemMode === 'real_hardware'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                  }`}
                >
                  {systemMode === 'real_hardware'
                    ? 'LIVE TRACKING ACTIVE'
                    : 'DEMO MODE ACTIVE'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Switch between live GPS tracking and demo mode, or set up bus GPS trackers and 4-camera CCTV units.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Explicit Mode Switcher (Admin Only) */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() =>
                  void handleAction(async () => {
                    await switchSystemMode('demo');
                    addToast({
                      title: 'Switched to Demo Mode',
                      message: 'Showing sample buses on the map.',
                      type: 'info',
                    });
                  })
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-display font-bold transition-all ${
                  systemMode === 'demo'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Demo Mode
              </button>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() =>
                  void handleAction(async () => {
                    await switchSystemMode('real_hardware');
                    addToast({
                      title: 'Switched to Live Tracking',
                      message: 'Now showing real buses, live GPS trackers, and CCTV cameras.',
                      type: 'success',
                    });
                  })
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-display font-bold transition-all ${
                  systemMode === 'real_hardware'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Live Tracking
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                void refreshAll();
                void refreshLogs();
              }}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'overview', label: 'Live Status', icon: Activity },
              {
                id: 'registry',
                label: 'Add Bus, GPS & CCTV',
                icon: Server,
              },
              { id: 'logs', label: 'Activity & Camera Logs', icon: History },
            ] as const
          ).map((tItem) => {
            const Icon = tItem.icon;
            const active = subTab === tItem.id;
            return (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setSubTab(tItem.id)}
                className={`px-4 py-2 rounded-2xl text-xs font-display font-bold flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-red-600 text-white shadow-md shadow-red-600/25'
                    : 'bg-white/80 dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 border border-white/90 dark:border-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tItem.label}
              </button>
            );
          })}
        </div>

        {formError && (
          <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* One-Time GPS Tracker Key */}
        {lastCreatedGpsSecret && (
          <div className="p-5 rounded-3xl bg-emerald-500/12 border border-emerald-500/40 text-slate-900 dark:text-white space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-display font-extrabold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <Wifi className="w-4 h-4" />
                Setup Key Ready for GPS Tracker{' '}
                <code className="font-mono">{lastCreatedGpsSecret.imei}</code>
              </span>
              <button
                type="button"
                onClick={clearCreatedGpsSecret}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <code className="px-3 py-1.5 rounded-xl bg-slate-950 text-emerald-300 text-xs font-mono">
                {lastCreatedGpsSecret.plainAuthSecret}
              </code>
              <button
                type="button"
                onClick={() =>
                  void navigator.clipboard?.writeText(
                    lastCreatedGpsSecret.plainAuthSecret
                  )
                }
                className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                Copy Key
              </button>
            </div>
          </div>
        )}

        {/* SUB-TAB 1: REAL-TIME HARDWARE STATUS DASHBOARD */}
        {subTab === 'overview' && (
          <div className="space-y-5">
            {/* 7 Fleet Hardware KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                {
                  label: 'Total Buses',
                  value: overview?.totalRegisteredBuses ?? vehicles.length,
                  cls: 'text-slate-900 dark:text-white',
                },
                {
                  label: 'Online Buses',
                  value: overview?.onlineBuses ?? 0,
                  cls: 'text-emerald-600 dark:text-emerald-400',
                },
                {
                  label: 'Offline Buses',
                  value: overview?.offlineBuses ?? vehicles.length,
                  cls: 'text-rose-600 dark:text-rose-400',
                },
                {
                  label: 'GPS Working',
                  value: overview?.activeGpsDevices ?? 0,
                  cls: 'text-blue-600 dark:text-blue-400',
                },
                {
                  label: 'CCTV Units',
                  value: overview?.activeMdvrDevices ?? 0,
                  cls: 'text-indigo-600 dark:text-indigo-400',
                },
                {
                  label: 'Live Cameras',
                  value: overview?.activeCctvStreams ?? 0,
                  cls: 'text-emerald-600 dark:text-emerald-400',
                },
                {
                  label: 'Device Issues',
                  value: overview?.hardwareErrors ?? 0,
                  cls: 'text-amber-600 dark:text-amber-400',
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl bg-white/88 dark:bg-slate-900/85 backdrop-blur-xl border border-white/95 dark:border-white/10 p-3.5 shadow-md"
                >
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {kpi.label}
                  </div>
                  <div className={`text-2xl font-display font-black mt-1 ${kpi.cls}`}>
                    {kpi.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Discovered / Unassigned Plug & Claim Banner */}
            {isAdmin && unassignedGpsDevices.length > 0 && (
              <div className="rounded-3xl bg-sky-500/12 border border-sky-500/35 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                    <Radio className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-display font-extrabold text-slate-900 dark:text-white">
                      {unassignedGpsDevices.length} New GPS Tracker
                      {unassignedGpsDevices.length === 1 ? '' : 's'} Found
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      New devices online (
                      {unassignedGpsDevices
                        .slice(0, 3)
                        .map((g) => g.imei)
                        .join(', ')}
                      {unassignedGpsDevices.length > 3 ? ', …' : ''}) and ready to connect to a bus.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('registry')}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-display font-bold flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Connect to Bus
                </button>
              </div>
            )}

            {/* Registered Physical Fleet Matrix */}
            <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-2xl border border-white/95 dark:border-white/15 shadow-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Buses &amp; Live 4-Camera Status ({vehicles.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setSubTab('registry')}
                  className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Bus / Device
                </button>
              </div>

              {vehicles.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <WifiOff className="w-9 h-9 text-slate-400 mx-auto" />
                  <div className="text-sm font-display font-extrabold text-slate-800 dark:text-white">
                    No Buses Added Yet
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Open <strong>Add Bus, GPS &amp; CCTV</strong> to add your first bus (for example{' '}
                    <code>BUS-001</code>) and link its GPS tracker and 4-camera CCTV unit.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100/80 dark:bg-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-3 px-4">Bus</th>
                        <th className="py-3 px-4">GPS Tracker</th>
                        <th className="py-3 px-4">Live Location</th>
                        <th className="py-3 px-4">CCTV Unit</th>
                        <th className="py-3 px-4">Cameras 1–4</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {vehicles.map((v) => {
                        const pos = v.latestPosition;
                        return (
                          <tr
                            key={v.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded bg-slate-900 text-white dark:bg-slate-700 font-mono font-bold text-[10.5px]">
                                  {v.vehicleCode}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono font-extrabold text-[11px] border border-slate-900">
                                  {v.registrationNumber}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-1">
                                {v.model} · {v.routeName}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 space-y-1">
                              <GpsStatusPill
                                status={
                                  v.gpsDevice?.connectionStatus || 'unassigned'
                                }
                              />
                              <div className="text-[10.5px] font-mono text-slate-500">
                                ID: {v.gpsDevice?.imei || '—'}
                              </div>
                              {v.gpsDevice &&
                                (v.gpsDevice.networkType === 'wifi' ||
                                  v.gpsDevice.networkType === 'dual_wifi_4g' ||
                                  v.gpsDevice.protocol.startsWith('wifi_')) && (
                                  <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-mono font-bold">
                                    <Wifi className="w-3 h-3" />
                                    <span>
                                      {v.gpsDevice.wifiSsid || 'Wi-Fi'}
                                      {v.gpsDevice.wifiRssiDbm != null
                                        ? ` (${v.gpsDevice.wifiRssiDbm} dBm)`
                                        : ''}
                                      {v.gpsDevice.localIp
                                        ? ` · ${v.gpsDevice.localIp}`
                                        : ''}
                                    </span>
                                  </div>
                                )}
                              <div className="text-[10px] text-slate-400">
                                Last seen:{' '}
                                {v.gpsDevice?.lastSeenAt
                                  ? formatColomboTime(v.gpsDevice.lastSeenAt)
                                  : 'Never'}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 font-mono text-[11px]">
                              {pos ? (
                                <div className="space-y-0.5">
                                  <div className="font-bold text-slate-800 dark:text-slate-100">
                                    {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}
                                  </div>
                                  <div className="text-slate-500">
                                    {pos.speedKmh} km/h · {pos.heading}° · Sats:{' '}
                                    {pos.satellites}
                                  </div>
                                  {pos.isStaleLastKnown && (
                                    <span className="text-[10px] text-rose-500 font-bold">
                                      LAST KNOWN LOCATION
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">
                                  Waiting for GPS update
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 space-y-1">
                              <MdvrStatusPill
                                status={
                                  v.mdvrDevice?.connectionStatus || 'unassigned'
                                }
                              />
                              <div className="text-[10.5px] font-mono text-slate-500">
                                ID: {v.mdvrDevice?.mdvrDeviceId || '—'}
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="flex flex-wrap gap-1">
                                {(v.mdvrDevice?.channels || []).map((ch) => (
                                  <span
                                    key={ch.id}
                                    title={ch.label}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                      ch.status === 'live'
                                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                        : ch.status === 'error'
                                          ? 'bg-amber-500/20 text-amber-700'
                                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                    }`}
                                  >
                                    C{ch.channelNumber}:{' '}
                                    {ch.status === 'live' ? 'LIVE' : 'OFFLINE'}
                                  </span>
                                ))}
                                {!v.mdvrDevice && (
                                  <span className="text-slate-400 text-[11px]">
                                    No camera unit linked
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setCctvModalVehicleId(v.id)}
                                className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Camera className="w-3.5 h-3.5" />
                                Live CCTV
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLocateVehicle(v)}
                                className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                Map
                              </button>
                              {v.gpsDevice && isAdmin && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(async () => {
                                      const res = await testGpsDevice(v.gpsDevice!.id);
                                      addToast({
                                        title: `GPS Check: ${v.gpsDevice!.imei}`,
                                        message: res.message,
                                        type: res.reachable ? 'success' : 'warning',
                                      });
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] font-bold"
                                >
                                  Check GPS
                                </button>
                              )}
                              {v.mdvrDevice && isAdmin && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAction(async () => {
                                      const probes = await Promise.all(
                                        ([1, 2, 3, 4] as const).map((c) =>
                                          testMdvrChannel(v.mdvrDevice!.id, c)
                                        )
                                      );
                                      const liveCnt = probes.filter((p) => p.reachable).length;
                                      addToast({
                                        title: `Camera Check (${v.mdvrDevice!.mdvrDeviceId})`,
                                        message: `${liveCnt}/4 cameras online. ${probes[0]?.details || ''}`,
                                        type: liveCnt === 4 ? 'success' : 'warning',
                                      });
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold"
                                >
                                  Check Cams
                                </button>
                              )}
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
        )}

        {/* SUB-TAB 2: ADD BUS, GPS & CAMERAS */}
        {subTab === 'registry' && (
          <div className="space-y-5">
            {!isAdmin && (
              <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                View-only account. Sign in as Fleet Admin (fleet@ashokleyland.lk) to add or edit buses and devices.
              </div>
            )}

            {/* 0. Auto-Discovered GPS Trackers */}
            {isAdmin && (
              <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-sky-500/30 p-5 shadow-lg space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Radio className="w-4 h-4 text-sky-600" />
                      Connect New GPS Trackers Automatically
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Turn on any new GPS tracker on your Wi-Fi or 4G network and it will appear below so you can link it to a bus in one click.
                    </p>
                  </div>
                  {provisionConfig && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-slate-700 dark:text-slate-200">
                        Server: http://{provisionConfig.lanIp}:
                        {window.location.port || '4000'}
                      </span>
                      <span className="px-2.5 py-1.5 rounded-xl bg-slate-950 text-sky-300 font-mono">
                        Setup Code: {provisionConfig.provisionKey}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(
                            `SERVER_BASE_URL=http://${provisionConfig.lanIp}:${window.location.port || '4000'}\nFLEET_PROVISION_KEY=${provisionConfig.provisionKey}`
                          );
                          addToast({
                            title: 'Setup Details Copied',
                            message: 'Server address and setup code copied to clipboard.',
                            type: 'success',
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        Copy Setup
                      </button>
                    </div>
                  )}
                </div>

                {unassignedGpsDevices.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      No new GPS trackers waiting right now. Power on a GPS tracker connected to Wi-Fi or 4G and it will show up here automatically.
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshAll()}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Check Now
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      New Devices Ready to Connect ({unassignedGpsDevices.length})
                    </div>
                    <div className="grid grid-cols-1 gap-3">
                      {unassignedGpsDevices.map((g, idx) => {
                        const defaultCode = `BUS-${String(vehicles.length + idx + 1).padStart(3, '0')}`;
                        const draft = claimDrafts[g.id] || {
                          mode: vehicles.some((v) => !v.gpsDeviceId)
                            ? 'existing'
                            : 'new',
                          vehicleId:
                            vehicles.find((v) => !v.gpsDeviceId)?.id || '',
                          vehicleCode: defaultCode,
                          registrationNumber: '',
                          routeId: routes[0]?.id || 'route-01',
                          replaceExisting: false,
                        };
                        const setDraft = (patch: Partial<typeof draft>) =>
                          setClaimDrafts((prev) => ({
                            ...prev,
                            [g.id]: { ...draft, ...patch },
                          }));

                        return (
                          <form
                            key={g.id}
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleAction(async () => {
                                const bound = await claimGpsDevice({
                                  gpsRecordId: g.id,
                                  vehicleId:
                                    draft.mode === 'existing'
                                      ? draft.vehicleId
                                      : undefined,
                                  vehicleCode:
                                    draft.mode === 'new'
                                      ? draft.vehicleCode
                                      : undefined,
                                  registrationNumber:
                                    draft.mode === 'new'
                                      ? draft.registrationNumber
                                      : undefined,
                                  routeId:
                                    draft.mode === 'new'
                                      ? draft.routeId
                                      : undefined,
                                  replaceExisting:
                                    draft.mode === 'existing'
                                      ? draft.replaceExisting
                                      : false,
                                });
                                addToast({
                                  title: `Claimed ${g.imei} → ${bound.vehicleCode}`,
                                  message: `${bound.registrationNumber} is now bound and live.`,
                                  type: 'success',
                                });
                              });
                            }}
                            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                          >
                            <div className="space-y-1 min-w-[220px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                                  {g.imei}
                                </span>
                                <GpsStatusPill status={g.connectionStatus} />
                              </div>
                              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                                <span>
                                  {g.wifiSsid || 'Wi-Fi'}
                                  {g.wifiRssiDbm != null
                                    ? ` (${g.wifiRssiDbm} dBm)`
                                    : ''}
                                  {g.localIp ? ` · ${g.localIp}` : ''}
                                </span>
                                <span>· Sats: {g.satellites}</span>
                                <span>
                                  · Seen:{' '}
                                  {g.lastSeenAt
                                    ? formatColomboTime(g.lastSeenAt)
                                    : 'Just provisioned'}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 flex-1 lg:justify-end">
                              <select
                                value={draft.mode}
                                onChange={(e) =>
                                  setDraft({
                                    mode: e.target.value as 'new' | 'existing',
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
                              >
                                  <option value="new">New Bus + Connect</option>
                                  <option value="existing">Existing Bus</option>
                              </select>

                              {draft.mode === 'existing' ? (
                                <>
                                  <select
                                    required
                                    value={draft.vehicleId}
                                    onChange={(e) =>
                                      setDraft({ vehicleId: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold min-w-[180px]"
                                  >
                                    <option value="">Select Bus...</option>
                                    {vehicles.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.vehicleCode} ({v.registrationNumber})
                                        {v.gpsDeviceId ? ' · Has GPS' : ''}
                                      </option>
                                    ))}
                                  </select>
                                  <label className="flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                    <input
                                      type="checkbox"
                                      checked={draft.replaceExisting}
                                      onChange={(e) =>
                                        setDraft({
                                          replaceExisting: e.target.checked,
                                        })
                                      }
                                      className="rounded accent-red-600"
                                    />
                                    Swap
                                  </label>
                                </>
                              ) : (
                                <>
                                  <input
                                    type="text"
                                    required
                                    value={draft.vehicleCode}
                                    onChange={(e) =>
                                      setDraft({ vehicleCode: e.target.value })
                                    }
                                    placeholder="BUS-001"
                                    className="w-24 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold uppercase"
                                  />
                                  <input
                                    type="text"
                                    required
                                    value={draft.registrationNumber}
                                    onChange={(e) =>
                                      setDraft({
                                        registrationNumber: e.target.value,
                                      })
                                    }
                                    placeholder="WP ND-3302"
                                    className="w-32 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-bold uppercase"
                                  />
                                  <select
                                    value={draft.routeId}
                                    onChange={(e) =>
                                      setDraft({ routeId: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold max-w-[175px]"
                                  >
                                    {routes.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        Rt {r.routeNumber}: {r.startTown} →{' '}
                                        {r.endTown}
                                      </option>
                                    ))}
                                  </select>
                                </>
                              )}

                              <button
                                type="submit"
                                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Connect to Bus
                              </button>
                            </div>
                          </form>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* 1. Register Physical Bus */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAction(async () => {
                    const created = await registerVehicle({
                      vehicleCode: vehCode,
                      registrationNumber: vehPlate,
                      model: vehModel,
                      routeId: vehRouteId,
                    });
                    setVehPlate('');
                    addToast({
                      title: `Bus Added: ${created.vehicleCode}`,
                      message: `${created.registrationNumber} is ready to link with GPS and CCTV.`,
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-red-600" />
                  1. Add a Bus
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Bus Code *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={vehCode}
                      onChange={(e) => setVehCode(e.target.value)}
                      placeholder="BUS-001"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono font-bold uppercase"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Registration Number *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={vehPlate}
                      onChange={(e) => setVehPlate(e.target.value)}
                      placeholder="WP ND-3302"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono font-bold uppercase"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Coach Model
                    </label>
                    <select
                      disabled={!isAdmin}
                      value={vehModel}
                      onChange={(e) => setVehModel(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      <option>LAL Viking 54-Seater</option>
                      <option>LAL Eagle Intercity AC</option>
                      <option>LAL Lynx Smart 42-Seater</option>
                      <option>LAL Oyster Highway Luxury</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Primary Route
                    </label>
                    <select
                      disabled={!isAdmin}
                      value={vehRouteId}
                      onChange={(e) => setVehRouteId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      {routes.map((r) => (
                        <option key={r.id} value={r.id}>
                          Rt {r.routeNumber}: {r.startTown} → {r.endTown}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Save Bus
                </button>
              </form>

              {/* 2. Add a GPS Tracker */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAction(async () => {
                    const out = await registerGpsDevice({
                      imei: gpsImei,
                      manufacturer: gpsMfg,
                      model: gpsModel,
                      protocol: gpsProtocol,
                      networkType: gpsNetworkType,
                      wifiSsid:
                        gpsNetworkType !== 'cellular_sim'
                          ? gpsWifiSsid
                          : undefined,
                      localIp:
                        gpsNetworkType !== 'cellular_sim'
                          ? gpsLocalIp
                          : undefined,
                      simNumber:
                        gpsNetworkType !== 'wifi' ? gpsSim : undefined,
                    });
                    setGpsImei('');
                    addToast({
                      title: `GPS Tracker Saved: ${out.device.imei}`,
                      message: 'Copy the setup key shown at the top of the page.',
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-sky-600" />
                    2. Add a GPS Tracker
                  </h3>

                  {/* Connection Type Toggle */}
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[10.5px] font-display font-bold">
                    {(
                      [
                        { id: 'wifi', label: 'Wi-Fi' },
                        { id: 'dual_wifi_4g', label: 'Wi-Fi + SIM' },
                        { id: 'cellular_sim', label: '4G SIM' },
                      ] as { id: GpsNetworkType; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => {
                          setGpsNetworkType(m.id);
                          if (m.id === 'wifi') {
                            setGpsProtocol('wifi_http_json');
                            setGpsMfg('ESP32 + u-blox');
                            setGpsModel('NEO-6M Wi-Fi');
                          } else if (m.id === 'cellular_sim') {
                            setGpsProtocol('http_webhook');
                            setGpsMfg('Teltonika');
                            setGpsModel('FMC130');
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg transition-all ${
                          gpsNetworkType === m.id
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      {gpsNetworkType === 'wifi'
                        ? 'Tracker ID *'
                        : 'GPS IMEI / ID *'}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={gpsImei}
                      onChange={(e) => setGpsImei(e.target.value)}
                      placeholder={
                        gpsNetworkType === 'wifi'
                          ? 'ESP32-GPS-01'
                          : '359632108499999'
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono font-bold"
                    />
                  </div>

                  {gpsNetworkType === 'wifi' ? (
                    <div>
                      <label className="font-bold text-slate-500 block mb-1">
                        Wi-Fi Name (SSID)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={gpsWifiSsid}
                        onChange={(e) => setGpsWifiSsid(e.target.value)}
                        placeholder="Bus-WiFi"
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                      />
                    </div>
                  ) : gpsNetworkType === 'dual_wifi_4g' ? (
                    <div>
                      <label className="font-bold text-slate-500 block mb-1">
                        Wi-Fi Name &amp; Backup SIM
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={gpsWifiSsid}
                          onChange={(e) => setGpsWifiSsid(e.target.value)}
                          placeholder="Bus-WiFi"
                          className="w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                        />
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={gpsSim}
                          onChange={(e) => setGpsSim(e.target.value)}
                          placeholder="+94 77..."
                          className="w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="font-bold text-slate-500 block mb-1">
                        SIM Phone Number
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={gpsSim}
                        onChange={(e) => setGpsSim(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                      />
                    </div>
                  )}
                </div>

                {gpsNetworkType !== 'cellular_sim' && (
                  <div className="px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-300 font-mono text-[10.5px] flex items-center gap-1.5 truncate">
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Server IP: {overview?.lanIp || window.location.hostname}
                    </span>
                  </div>
                )}

                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowGpsAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-display font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Advanced Settings
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showGpsAdvanced ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showGpsAdvanced && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/55 border border-slate-200/70 dark:border-slate-700/70">
                      <div>
                        <label className="font-bold text-slate-500 block mb-1">
                          Connection Type
                        </label>
                        <select
                          disabled={!isAdmin}
                          value={gpsProtocol}
                          onChange={(e) =>
                            setGpsProtocol(e.target.value as GpsProtocolAdapterId)
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 font-bold"
                        >
                          <option value="wifi_http_json">
                            Wi-Fi (Standard Web)
                          </option>
                          <option value="wifi_udp">
                            Wi-Fi (Fast Direct)
                          </option>
                          <option value="mqtt_json">Wi-Fi / Cloud Messaging</option>
                          <option value="tcp_nmea_json">
                            Local Network GPS
                          </option>
                          <option value="http_webhook">Web Link (HTTP)</option>
                          <option value="teltonika_codec8">Teltonika GPS</option>
                          <option value="concox_gt06">Concox GT06</option>
                          <option value="jtt808">JT/T 808 Tracker</option>
                          <option value="vendor_api">Cloud GPS Service</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-bold text-slate-500 block mb-1">
                          Device Brand &amp; Model
                        </label>
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={`${gpsMfg} ${gpsModel}`.trim()}
                          onChange={(e) => {
                            const [m, ...rest] = e.target.value.split(' ');
                            setGpsMfg(m || '');
                            setGpsModel(rest.join(' '));
                          }}
                          placeholder="ESP32 + GPS"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 font-bold"
                        />
                      </div>
                      {gpsNetworkType !== 'cellular_sim' && (
                        <div className="sm:col-span-2">
                          <label className="font-bold text-slate-500 block mb-1">
                            Device IP (optional)
                          </label>
                          <input
                            type="text"
                            disabled={!isAdmin}
                            value={gpsLocalIp}
                            onChange={(e) => setGpsLocalIp(e.target.value)}
                            placeholder="Filled automatically when device connects"
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 font-mono text-[11px]"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Save GPS Tracker &amp; Get Key
                </button>
              </form>

              {/* 3. Add a 4-Camera CCTV Unit */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAction(async () => {
                    const created = await registerMdvrDevice({
                      mdvrDeviceId: mdvrCode,
                      manufacturer: mdvrMfg,
                      model: mdvrModel,
                      protocol: mdvrProtocol,
                      privateHost: mdvrHost,
                      rtspPort: Number(mdvrPort) || 554,
                      username: mdvrUser,
                      password: mdvrPass,
                    });
                    setMdvrCode('');
                    setMdvrPass('');
                    addToast({
                      title: `CCTV Unit Added: ${created.mdvrDeviceId}`,
                      message: 'Camera login saved securely.',
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Video className="w-4 h-4 text-indigo-600" />
                  3. Add a 4-Camera CCTV Unit
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      CCTV Unit ID *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={mdvrCode}
                      onChange={(e) => setMdvrCode(e.target.value)}
                      placeholder="MDVR-LAL-001"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Camera Address / IP
                    </label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={mdvrHost}
                      onChange={(e) => setMdvrHost(e.target.value)}
                      placeholder="10.8.0.25"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Camera Username
                    </label>
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={mdvrUser}
                      onChange={(e) => setMdvrUser(e.target.value)}
                      placeholder="admin"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Camera Password
                    </label>
                    <input
                      type="password"
                      disabled={!isAdmin}
                      value={mdvrPass}
                      onChange={(e) => setMdvrPass(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                    />
                  </div>
                </div>

                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowMdvrAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-display font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Advanced Settings
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showMdvrAdvanced ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showMdvrAdvanced && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/55 border border-slate-200/70 dark:border-slate-700/70">
                      <div>
                        <label className="font-bold text-slate-500 block mb-1">
                          Video Stream Type
                        </label>
                        <select
                          disabled={!isAdmin}
                          value={mdvrProtocol}
                          onChange={(e) =>
                            setMdvrProtocol(e.target.value as MdvrProtocolType)
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 font-bold"
                        >
                          <option value="rtsp">Standard Live Video (RTSP)</option>
                          <option value="onvif">ONVIF Camera</option>
                          <option value="webrtc_whep">Direct Browser Live Stream</option>
                          <option value="hls">HLS Video Stream</option>
                          <option value="jt1078_gateway">Bus MDVR Gateway</option>
                          <option value="vendor_cloud_api">Camera Cloud Account</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-bold text-slate-500 block mb-1">
                          Port Number
                        </label>
                        <input
                          type="number"
                          disabled={!isAdmin}
                          value={mdvrPort}
                          onChange={(e) => setMdvrPort(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Save 4-Camera CCTV Unit
                </button>
              </form>

              {/* 4. Link GPS or CCTV to a Bus */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAction(async () => {
                    await assignDevice(
                      assignVehicleId,
                      assignType,
                      assignDeviceId,
                      replaceExisting,
                      replaceExisting ? 'Replaced bus device' : undefined
                    );
                    addToast({
                      title: 'Device Connected',
                      message: `${assignType === 'gps' ? 'GPS tracker' : '4-camera CCTV unit'} is now linked to the selected bus.`,
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-emerald-600" />
                  4. Link GPS or CCTV to a Bus
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Select Bus
                    </label>
                    <select
                      required
                      disabled={!isAdmin}
                      value={assignVehicleId}
                      onChange={(e) => setAssignVehicleId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      <option value="">Choose Bus...</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.vehicleCode} ({v.registrationNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Device Type
                    </label>
                    <select
                      disabled={!isAdmin}
                      value={assignType}
                      onChange={(e) => {
                        setAssignType(e.target.value as 'gps' | 'mdvr');
                        setAssignDeviceId('');
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      <option value="gps">GPS Tracker</option>
                      <option value="mdvr">4-Camera CCTV</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      {assignType === 'gps' ? 'GPS Tracker ID' : 'CCTV Unit ID'}
                    </label>
                    <select
                      required
                      disabled={!isAdmin}
                      value={assignDeviceId}
                      onChange={(e) => setAssignDeviceId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono font-bold"
                    >
                      <option value="">Choose Device...</option>
                      {assignType === 'gps'
                        ? gpsDevices.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.imei} {g.assignedVehicleId ? '(In Use)' : '(Free)'}
                            </option>
                          ))
                        : mdvrDevices.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.mdvrDeviceId}{' '}
                              {m.assignedVehicleId ? '(In Use)' : '(Free)'}
                            </option>
                          ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="rounded accent-red-600"
                  />
                  Replace the current {assignType === 'gps' ? 'GPS tracker' : 'CCTV unit'} if this bus already has one
                </label>

                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Connect to Bus
                </button>
              </form>
            </div>

            {/* Registered Devices Management Lists */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* GPS Modules List */}
              <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
                <h4 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Saved GPS Trackers ({gpsDevices.length})
                </h4>
                {gpsDevices.map((g) => (
                  <div
                    key={g.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-extrabold text-slate-900 dark:text-white">
                        {g.imei}{' '}
                        <span className="text-[10px] text-slate-400">
                          (key ****{g.authKeyLast4})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>
                          {g.manufacturer} {g.model}
                        </span>
                        {(g.networkType === 'wifi' ||
                          g.networkType === 'dual_wifi_4g' ||
                          g.protocol.startsWith('wifi_')) && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-mono font-bold inline-flex items-center gap-1">
                            <Wifi className="w-3 h-3" />
                            {g.wifiSsid || 'Wi-Fi'}
                            {g.wifiRssiDbm != null ? ` ${g.wifiRssiDbm}dBm` : ''}
                            {g.localIp ? ` (${g.localIp})` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <GpsStatusPill status={g.connectionStatus} />
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAction(async () => {
                              await rotateGpsSecret(g.id);
                            })
                          }
                          title="Generate New Key"
                          className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* MDVRs + Channel Label Config List */}
              <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
                <h4 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Saved 4-Camera CCTV Units ({mdvrDevices.length})
                </h4>
                {mdvrDevices.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-extrabold text-slate-900 dark:text-white">
                          {m.mdvrDeviceId}{' '}
                          <span className="text-[10px] text-emerald-600">
                            {m.hasCredentials ? '(Password Saved)' : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.manufacturer} · {m.privateHost || 'Automatic Stream'}
                        </div>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            if (editingMdvrId === m.id) {
                              setEditingMdvrId(null);
                            } else {
                              setEditingMdvrId(m.id);
                              setChannelDrafts(
                                m.channels.map((c) => ({
                                  channelNumber: c.channelNumber,
                                  label: c.label,
                                  streamPath: c.streamPath,
                                  enabled: c.enabled,
                                }))
                              );
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold"
                        >
                          {editingMdvrId === m.id ? 'Close' : 'Edit 4 Cameras'}
                        </button>
                      )}
                    </div>

                    {editingMdvrId === m.id && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                        {channelDrafts.map((cd, i) => (
                          <div
                            key={cd.channelNumber}
                            className="grid grid-cols-12 gap-2 items-center"
                          >
                            <span className="col-span-2 font-mono font-bold">
                              CH 0{cd.channelNumber}
                            </span>
                            <input
                              type="text"
                              value={cd.label}
                              onChange={(e) => {
                                const next = [...channelDrafts];
                                next[i] = { ...cd, label: e.target.value };
                                setChannelDrafts(next);
                              }}
                              className="col-span-5 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            />
                            <input
                              type="text"
                              value={cd.streamPath}
                              onChange={(e) => {
                                const next = [...channelDrafts];
                                next[i] = { ...cd, streamPath: e.target.value };
                                setChannelDrafts(next);
                              }}
                              placeholder="camera stream link"
                              className="col-span-4 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono"
                            />
                            <input
                              type="checkbox"
                              checked={cd.enabled}
                              onChange={(e) => {
                                const next = [...channelDrafts];
                                next[i] = { ...cd, enabled: e.target.checked };
                                setChannelDrafts(next);
                              }}
                              className="col-span-1"
                            />
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            void handleAction(async () => {
                              await updateMdvrChannels(m.id, channelDrafts);
                              setEditingMdvrId(null);
                              addToast({
                                title: 'Cameras Updated',
                                message: `Saved camera names and links for ${m.mdvrDeviceId}.`,
                                type: 'success',
                              });
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold"
                        >
                          Save Camera Settings
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Delete / Unassign Vehicles Quick Admin Row */}
            {vehicles.length > 0 && isAdmin && (
              <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-2">
                <h4 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Manage Added Buses
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  {vehicles.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                    >
                      <span className="font-bold">
                        {v.vehicleCode} · {v.registrationNumber}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {v.gpsDeviceId && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleAction(() => unassignDevice(v.id, 'gps'))
                            }
                            className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 font-bold"
                          >
                            Remove GPS
                          </button>
                        )}
                        {v.mdvrDeviceId && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleAction(() => unassignDevice(v.id, 'mdvr'))
                            }
                            className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 font-bold"
                          >
                            Remove CCTV
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleAction(() => deleteVehicle(v.id))
                          }
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title="Delete Bus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: ACTIVITY & CAMERA LOGS */}
        {subTab === 'logs' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
              <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Wifi className="w-4 h-4 text-blue-500" />
                GPS &amp; Device Activity ({events.length})
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1 text-xs">
                {events.length === 0 ? (
                  <p className="text-slate-400">No activity recorded yet.</p>
                ) : (
                  events.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-[10.5px] uppercase text-red-600 dark:text-red-400">
                          {ev.eventType} · {ev.entityId}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {formatColomboTime(ev.timestamp)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 mt-1">
                        {ev.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-5">
              <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                  CCTV Viewing Log ({cctvAccessLogs.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1 text-xs">
                  {cctvAccessLogs.length === 0 ? (
                    <p className="text-slate-400">No camera viewing records yet.</p>
                  ) : (
                    cctvAccessLogs.map((l) => (
                      <div
                        key={l.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-slate-800 dark:text-white">
                            {l.userEmail} · {l.action}
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-500">
                            {l.registrationNumber} CH 0{l.channelNumber} · IP {l.ipAddress}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          {formatColomboTime(l.timestamp)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-emerald-500" />
                  Device Link History ({assignments.length})
                </h3>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1 text-xs">
                  {assignments.length === 0 ? (
                    <p className="text-slate-400">No device links recorded yet.</p>
                  ) : (
                    assignments.map((a) => (
                      <div
                        key={a.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold">
                            {a.vehicleCode} ← {a.deviceType === 'gps' ? 'GPS' : 'CCTV'}{' '}
                            {a.deviceIdentifier}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            By {a.assignedBy}
                            {a.unassignedAt
                              ? ` · Removed (${a.replaceReason || 'replaced'})`
                              : ' · Active'}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          {formatColomboTime(a.assignedAt)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
