import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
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
  Trash2,
  Video,
  Wifi,
  WifiOff,
  Code2,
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
  const [showEsp32Sketch, setShowEsp32Sketch] = useState<boolean>(true);

  // Forms: MDVR
  const [mdvrCode, setMdvrCode] = useState('');
  const [mdvrMfg, setMdvrMfg] = useState('Hikvision / Streamax');
  const [mdvrModel, setMdvrModel] = useState('4CH-4G-MDVR');
  const [mdvrProtocol, setMdvrProtocol] = useState<MdvrProtocolType>('rtsp');
  const [mdvrHost, setMdvrHost] = useState('');
  const [mdvrPort, setMdvrPort] = useState('554');
  const [mdvrUser, setMdvrUser] = useState('');
  const [mdvrPass, setMdvrPass] = useState('');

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
        title: 'Switch to Real Hardware Mode',
        message: `Live physical GPS map display is active only when Real Hardware Mode is selected.`,
        type: 'warning',
      });
      return;
    }
    if (!v.latestPosition) {
      addToast({
        title: `No GPS Coordinates Yet (${v.vehicleCode})`,
        message: 'Waiting for first authenticated GPS fix from assigned module.',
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
                  PEROVIN Real-World Hardware &amp; 4-CH CCTV Synchronization
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-display font-extrabold border ${
                    systemMode === 'real_hardware'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                  }`}
                >
                  {systemMode === 'real_hardware'
                    ? 'REAL HARDWARE MODE ACTIVE'
                    : 'DEMO MODE ACTIVE'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Strict Demo / Real Hardware isolation · Authenticated GPS ingestion (HTTP, MQTT/TLS, TCP) · Token-signed WebRTC/HLS 4-channel MDVR gateway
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
                      title: 'Switched to DEMO MODE',
                      message: 'Simulated fleet restored. Real hardware ingestion remains isolated.',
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
                      title: 'Switched to REAL HARDWARE MODE',
                      message:
                        'Simulation halted. Map & CCTV now display genuine registered hardware only.',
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
                Real Hardware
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
              { id: 'overview', label: 'Hardware Status Dashboard', icon: Activity },
              {
                id: 'registry',
                label: 'Bus, GPS & 4-CH MDVR Registration',
                icon: Server,
              },
              { id: 'logs', label: 'Connection History & CCTV Audit', icon: History },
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

        {/* One-Time GPS Device Secret & Wi-Fi ESP32 Firmware Generator */}
        {lastCreatedGpsSecret && (
          <div className="p-5 rounded-3xl bg-emerald-500/12 border border-emerald-500/40 text-slate-900 dark:text-white space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-display font-extrabold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <Wifi className="w-4 h-4" />
                Wi-Fi / Hardware Auth Key Generated for Device{' '}
                <code className="font-mono">{lastCreatedGpsSecret.imei}</code>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEsp32Sketch((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-amber-300 text-[11px] font-display font-bold inline-flex items-center gap-1"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  {showEsp32Sketch ? 'Hide ESP32 Wi-Fi Code' : 'ESP32 Wi-Fi Code'}
                </button>
                <button
                  type="button"
                  onClick={clearCreatedGpsSecret}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                >
                  Dismiss
                </button>
              </div>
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
                Copy Secret
              </button>
              <span className="px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-500/30 text-[11px] font-mono text-slate-700 dark:text-slate-200">
                Wi-Fi LAN Endpoint: http://{overview?.lanIp || window.location.hostname}:{window.location.port || '4000'}/api/hardware/gps/ingest · UDP :{overview?.wifiUdpPort || 5028}
              </span>
            </div>

            {showEsp32Sketch && (
              <div className="rounded-2xl bg-slate-950 border border-white/10 p-3.5 space-y-2 text-slate-200">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-display font-bold text-amber-300">
                    Ready-to-Flash ESP32 / NodeMCU Wi-Fi + NEO-6M GPS Sketch (HTTP JSON over Wi-Fi)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const hostIp = overview?.lanIp || window.location.hostname;
                      const port = window.location.port || '4000';
                      const sketch = `#include <WiFi.h>\n#include <HTTPClient.h>\n#include <TinyGPSPlus.h>\n\nconst char* WIFI_SSID = "${gpsWifiSsid || 'YOUR_WIFI_SSID'}";\nconst char* WIFI_PASS = "YOUR_WIFI_PASSWORD";\nconst char* INGEST_URL = "http://${hostIp}:${port}/api/hardware/gps/ingest";\nconst char* DEVICE_ID  = "${lastCreatedGpsSecret.imei}";\nconst char* DEVICE_KEY = "${lastCreatedGpsSecret.plainAuthSecret}";\n\nTinyGPSPlus gps;\nHardwareSerial gpsSerial(2); // RX=16, TX=17\n\nvoid setup() {\n  Serial.begin(115200);\n  gpsSerial.begin(9600, SERIAL_8N1, 16, 17);\n  WiFi.begin(WIFI_SSID, WIFI_PASS);\n  while (WiFi.status() != WL_CONNECTED) delay(500);\n}\n\nvoid loop() {\n  while (gpsSerial.available()) gps.encode(gpsSerial.read());\n  if (gps.location.isUpdated() && WiFi.status() == WL_CONNECTED) {\n    HTTPClient http;\n    http.begin(INGEST_URL);\n    http.addHeader("Content-Type", "application/json");\n    http.addHeader("X-Device-Key", DEVICE_KEY);\n    String payload = "{\\"imei\\":\\"" + String(DEVICE_ID) + "\\"," +\n                     "\\"lat\\":" + String(gps.location.lat(), 6) + "," +\n                     "\\"lng\\":" + String(gps.location.lng(), 6) + "," +\n                     "\\"speed\\":" + String(gps.speed.kmph(), 1) + "," +\n                     "\\"heading\\":" + String(gps.course.deg(), 0) + "," +\n                     "\\"satellites\\":" + String(gps.satellites.value()) + "," +\n                     "\\"rssi\\":" + String(WiFi.RSSI()) + "," +\n                     "\\"ssid\\":\\"" + String(WIFI_SSID) + "\\"," +\n                     "\\"ip\\":\\"" + WiFi.localIP().toString() + "\\"," +\n                     "\\"ignition\\":true}";\n    http.POST(payload);\n    http.end();\n    delay(2000);\n  }\n}`;
                      void navigator.clipboard?.writeText(sketch);
                      addToast({
                        title: 'ESP32 Wi-Fi GPS Sketch Copied',
                        message: 'Paste into Arduino IDE / PlatformIO and set your Wi-Fi password.',
                        type: 'success',
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-display font-extrabold text-[10.5px] inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    Copy ESP32 Sketch
                  </button>
                </div>
                <pre className="text-[10.5px] font-mono text-emerald-300 overflow-x-auto leading-relaxed max-h-44">
{`POST http://${overview?.lanIp || window.location.hostname}:${window.location.port || '4000'}/api/hardware/gps/ingest
Header: X-Device-Key: ${lastCreatedGpsSecret.plainAuthSecret}
Body:   { "imei": "${lastCreatedGpsSecret.imei}", "lat": 6.9344, "lng": 79.8528, "speed": 48, "heading": 90, "rssi": -54, "ssid": "${gpsWifiSsid || 'Coach-WiFi-2.4G'}", "ignition": true }`}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 1: REAL-TIME HARDWARE STATUS DASHBOARD */}
        {subTab === 'overview' && (
          <div className="space-y-5">
            {/* 7 Fleet Hardware KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                {
                  label: 'Registered Buses',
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
                  label: 'Active GPS',
                  value: overview?.activeGpsDevices ?? 0,
                  cls: 'text-blue-600 dark:text-blue-400',
                },
                {
                  label: 'Active MDVRs',
                  value: overview?.activeMdvrDevices ?? 0,
                  cls: 'text-indigo-600 dark:text-indigo-400',
                },
                {
                  label: 'CCTV Streams',
                  value: overview?.activeCctvStreams ?? 0,
                  cls: 'text-emerald-600 dark:text-emerald-400',
                },
                {
                  label: 'Hardware Errors',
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

            {/* Ingestion & Gateway Adapters Health Strip */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {(overview?.adapters || []).map((ad) => (
                <div
                  key={ad.id}
                  className="rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-white/95 dark:border-white/10 p-3.5 shadow-sm space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-display font-extrabold text-slate-900 dark:text-white truncate">
                      {ad.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        ad.status === 'active'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : ad.status === 'unconfigured'
                            ? 'bg-slate-500/15 text-slate-500'
                            : 'bg-rose-500/15 text-rose-600'
                      }`}
                    >
                      {ad.status}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {ad.transport}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                    {ad.details}
                  </p>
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
                      {unassignedGpsDevices.length} New GPS Module
                      {unassignedGpsDevices.length === 1 ? '' : 's'} Ready to Claim
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      Auto-provisioned modules (
                      {unassignedGpsDevices
                        .slice(0, 3)
                        .map((g) => g.imei)
                        .join(', ')}
                      {unassignedGpsDevices.length > 3 ? ', …' : ''}) are online and waiting to be bound to a bus.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('registry')}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-display font-bold flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Claim &amp; Bind to Buses
                </button>
              </div>
            )}

            {/* Registered Physical Fleet Matrix */}
            <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-2xl border border-white/95 dark:border-white/15 shadow-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Registered Physical Buses &amp; Live 4-Channel CCTV Matrix ({vehicles.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setSubTab('registry')}
                  className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Register Bus / Hardware
                </button>
              </div>

              {vehicles.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <WifiOff className="w-9 h-9 text-slate-400 mx-auto" />
                  <div className="text-sm font-display font-extrabold text-slate-800 dark:text-white">
                    No Physical Buses Registered Yet
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Physical buses never invent fake coordinates. Open{' '}
                    <strong>Bus, GPS &amp; 4-CH MDVR Registration</strong> to register your first vehicle (e.g.{' '}
                    <code>BUS-001</code>), bind a GPS IMEI &amp; 4-channel MDVR, and stream real hardware telemetry.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100/80 dark:bg-slate-800 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-3 px-4">Vehicle</th>
                        <th className="py-3 px-4">GPS Module &amp; Fix</th>
                        <th className="py-3 px-4">Real Telemetry</th>
                        <th className="py-3 px-4">MDVR Status</th>
                        <th className="py-3 px-4">CCTV Channels 1–4</th>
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
                                      LAST KNOWN POSITION
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">
                                  No telemetry packet yet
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
                                    4 channels offline (No MDVR)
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
                                CCTV (2×2)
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
                                        title: `GPS Test: ${v.gpsDevice!.imei}`,
                                        message: res.message,
                                        type: res.reachable ? 'success' : 'warning',
                                      });
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] font-bold"
                                >
                                  Test GPS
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
                                        title: `MDVR Test (${v.mdvrDevice!.mdvrDeviceId})`,
                                        message: `${liveCnt}/4 channels live. ${probes[0]?.details || ''}`,
                                        type: liveCnt === 4 ? 'success' : 'warning',
                                      });
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold"
                                >
                                  Test Cams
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

        {/* SUB-TAB 2: PHYSICAL BUS, GPS & 4-CHANNEL MDVR REGISTRATION */}
        {subTab === 'registry' && (
          <div className="space-y-5">
            {!isAdmin && (
              <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                Viewer role is read-only. Sign in as Fleet Admin (`fleet@ashokleyland.lk`) to register or modify physical hardware.
              </div>
            )}

            {/* 0. Zero-Touch Plug & Claim Fleet Provisioning */}
            {isAdmin && (
              <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-sky-500/30 p-5 shadow-lg space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Radio className="w-4 h-4 text-sky-600" />
                      Zero-Touch &ldquo;Plug &amp; Claim&rdquo; ESP32-C3 Fleet Onboarding
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Flash all 100 ESP32-C3 boards with the same firmware (<code>firmware/BusTracker_C3/BusTracker_C3.ino</code>). Each board auto-registers using its chip MAC ID and appears below for 1-click bus binding.
                    </p>
                  </div>
                  {provisionConfig && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-slate-700 dark:text-slate-200">
                        Server: http://{provisionConfig.lanIp}:
                        {window.location.port || '4000'}
                      </span>
                      <span className="px-2.5 py-1.5 rounded-xl bg-slate-950 text-sky-300 font-mono">
                        Provision Key: {provisionConfig.provisionKey}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(
                            `SERVER_BASE_URL=http://${provisionConfig.lanIp}:${window.location.port || '4000'}\nFLEET_PROVISION_KEY=${provisionConfig.provisionKey}`
                          );
                          addToast({
                            title: 'Provisioning Config Copied',
                            message: 'Paste SERVER_BASE_URL & FLEET_PROVISION_KEY into BusTracker_C3.ino or /setup.',
                            type: 'success',
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        Copy Config
                      </button>
                    </div>
                  )}
                </div>

                {unassignedGpsDevices.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      No unassigned GPS modules waiting. Power on any flashed ESP32-C3 on your Wi-Fi/4G network and it will appear here automatically.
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
                      Discovered &amp; Unassigned Modules ({unassignedGpsDevices.length})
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
                                <option value="new">New Bus + Bind</option>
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
                                Claim &amp; Bind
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
                      title: `Physical Bus Registered: ${created.vehicleCode}`,
                      message: `${created.registrationNumber} ready for GPS & MDVR assignment.`,
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-red-600" />
                  1. Register Physical Bus
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Vehicle ID *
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
                  Register Bus Record
                </button>
              </form>

              {/* 2. Register Physical GPS Module (Wi-Fi First-Class Support) */}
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
                      title: `${
                        gpsNetworkType === 'wifi' ? 'Wi-Fi GPS' : 'GPS'
                      } Registered: ${out.device.imei}`,
                      message:
                        'Copy the one-time Device Key & ESP32 Wi-Fi Sketch shown above.',
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-sky-600" />
                    2. Register GPS Module (Wi-Fi / 4G)
                  </h3>

                  {/* Transport Mode Toggle Pills */}
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-[10.5px] font-display font-bold">
                    {(
                      [
                        { id: 'wifi', label: 'Wi-Fi Module' },
                        { id: 'dual_wifi_4g', label: 'Wi-Fi + 4G' },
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

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      {gpsNetworkType === 'wifi'
                        ? 'Wi-Fi Module ID / MAC *'
                        : 'GPS IMEI / Device ID *'}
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
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Wi-Fi / Network Protocol
                    </label>
                    <select
                      disabled={!isAdmin}
                      value={gpsProtocol}
                      onChange={(e) =>
                        setGpsProtocol(e.target.value as GpsProtocolAdapterId)
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      <option value="wifi_http_json">
                        Wi-Fi HTTP JSON (ESP32 / NodeMCU / Pi W)
                      </option>
                      <option value="wifi_udp">
                        Wi-Fi UDP Datagram (Port {overview?.wifiUdpPort || 5028})
                      </option>
                      <option value="mqtt_json">Wi-Fi / TLS MQTT JSON</option>
                      <option value="tcp_nmea_json">
                        Wi-Fi / LAN TCP NMEA-0183
                      </option>
                      <option value="http_webhook">HTTP REST / Webhook</option>
                      <option value="teltonika_codec8">Teltonika Codec 8/8E</option>
                      <option value="concox_gt06">Concox GT06</option>
                      <option value="jtt808">JT/T 808 Terminal</option>
                      <option value="vendor_api">Vendor Cloud API</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Hardware Board &amp; GPS Chip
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
                      placeholder="ESP32 + u-blox NEO-6M"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    />
                  </div>

                  {gpsNetworkType === 'wifi' ? (
                    <div>
                      <label className="font-bold text-slate-500 block mb-1">
                        Wi-Fi SSID (Hotspot / Router)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={gpsWifiSsid}
                        onChange={(e) => setGpsWifiSsid(e.target.value)}
                        placeholder="Coach-WiFi-2.4G"
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                      />
                    </div>
                  ) : gpsNetworkType === 'dual_wifi_4g' ? (
                    <div>
                      <label className="font-bold text-slate-500 block mb-1">
                        Wi-Fi SSID &amp; Fallback SIM
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          disabled={!isAdmin}
                          value={gpsWifiSsid}
                          onChange={(e) => setGpsWifiSsid(e.target.value)}
                          placeholder="Coach-WiFi"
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
                        M2M SIM Number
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5 text-[11px]">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={gpsLocalIp}
                      onChange={(e) => setGpsLocalIp(e.target.value)}
                      placeholder="Static IP (optional — auto-detected from Wi-Fi packet)"
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-[11px]"
                    />
                    <div className="px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-300 font-mono text-[10.5px] flex items-center gap-1.5 truncate">
                      <Wifi className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Server IP: {overview?.lanIp || window.location.hostname}
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Register {gpsNetworkType === 'wifi' ? 'Wi-Fi GPS Module' : 'GPS Module'} &amp; Generate Key
                </button>
              </form>

              {/* 3. Register 4-Channel MDVR */}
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
                      title: `4-CH MDVR Registered: ${created.mdvrDeviceId}`,
                      message: 'Credentials AES-256 encrypted on backend.',
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Video className="w-4 h-4 text-indigo-600" />
                  3. Register 4-Channel 4G/5G MDVR
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      MDVR Device ID *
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
                      Streaming Protocol
                    </label>
                    <select
                      disabled={!isAdmin}
                      value={mdvrProtocol}
                      onChange={(e) =>
                        setMdvrProtocol(e.target.value as MdvrProtocolType)
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      <option value="rtsp">RTSP / RTSPS -&gt; WebRTC Gateway</option>
                      <option value="onvif">ONVIF Profile S/T</option>
                      <option value="webrtc_whep">Direct WebRTC WHEP</option>
                      <option value="hls">HLS Upstream Proxy</option>
                      <option value="jt1078_gateway">JT/T 1078 MDVR Gateway</option>
                      <option value="vendor_cloud_api">Vendor Cloud SDK Proxy</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Private VPN / Tunnel Host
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
                      RTSP Port
                    </label>
                    <input
                      type="number"
                      disabled={!isAdmin}
                      value={mdvrPort}
                      onChange={(e) => setMdvrPort(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Device Username (Encrypted)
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
                      Device Password (Never Sent to UI)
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
                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Register 4-Channel MDVR Unit
                </button>
              </form>

              {/* 4. Atomic Hardware Assignment & Replacement */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAction(async () => {
                    await assignDevice(
                      assignVehicleId,
                      assignType,
                      assignDeviceId,
                      replaceExisting,
                      replaceExisting ? 'Admin hardware swap' : undefined
                    );
                    addToast({
                      title: 'Hardware Bound Safely',
                      message: `${assignType.toUpperCase()} unit assigned exclusively to selected bus.`,
                      type: 'success',
                    });
                  });
                }}
                className="rounded-3xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-xl border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3"
              >
                <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-emerald-600" />
                  4. Assign or Replace Bus Hardware (Conflict Protected)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Target Vehicle
                    </label>
                    <select
                      required
                      disabled={!isAdmin}
                      value={assignVehicleId}
                      onChange={(e) => setAssignVehicleId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                    >
                      <option value="">Select Bus...</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.vehicleCode} ({v.registrationNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      Hardware Type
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
                      <option value="gps">GPS Module</option>
                      <option value="mdvr">4-CH MDVR</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-500 block mb-1">
                      {assignType === 'gps' ? 'GPS IMEI' : 'MDVR Unit'}
                    </label>
                    <select
                      required
                      disabled={!isAdmin}
                      value={assignDeviceId}
                      onChange={(e) => setAssignDeviceId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono font-bold"
                    >
                      <option value="">Select Device...</option>
                      {assignType === 'gps'
                        ? gpsDevices.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.imei} {g.assignedVehicleId ? '(Assigned)' : '(Free)'}
                            </option>
                          ))
                        : mdvrDevices.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.mdvrDeviceId}{' '}
                              {m.assignedVehicleId ? '(Assigned)' : '(Free)'}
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
                  Replace existing {assignType.toUpperCase()} device on this vehicle (logs audit trail)
                </label>

                <button
                  type="submit"
                  disabled={!isAdmin}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-display font-bold flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Bind Hardware Device Exclusively
                </button>
              </form>
            </div>

            {/* Registered Devices Management Lists */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* GPS Modules List */}
              <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
                <h4 className="text-sm font-display font-extrabold text-slate-900 dark:text-white">
                  Registered GPS Modules ({gpsDevices.length})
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
                          {g.manufacturer} {g.model} · {g.protocol}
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
                          title="Rotate GPS Device Key"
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
                  Registered 4-Channel MDVRs ({mdvrDevices.length})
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
                            {m.hasCredentials ? '(Creds Encrypted)' : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.manufacturer} · {m.protocol.toUpperCase()} · Host:{' '}
                          {m.privateHost || 'Gateway Path'}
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
                          {editingMdvrId === m.id ? 'Close' : 'Configure 4 Cams'}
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
                              placeholder="gateway/path"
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
                                title: '4 Camera Channels Updated',
                                message: `Saved labels & Media Gateway paths for ${m.mdvrDeviceId}.`,
                                type: 'success',
                              });
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold"
                        >
                          Save Camera Config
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
                  Registered Vehicles Quick Actions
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
                            Unbind GPS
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
                            Unbind MDVR
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleAction(() => deleteVehicle(v.id))
                          }
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title="Delete Vehicle"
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

        {/* SUB-TAB 3: HARDWARE EVENTS, ASSIGNMENT HISTORY & CCTV ACCESS LOGS */}
        {subTab === 'logs' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-3xl bg-white/88 dark:bg-slate-900/88 border border-white/95 dark:border-white/15 p-5 shadow-lg space-y-3">
              <h3 className="text-sm font-display font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Wifi className="w-4 h-4 text-blue-500" />
                Device Communication &amp; Connection Events ({events.length})
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1 text-xs">
                {events.length === 0 ? (
                  <p className="text-slate-400">No connection events logged yet.</p>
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
                  CCTV Stream Access Audit Log ({cctvAccessLogs.length})
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1 text-xs">
                  {cctvAccessLogs.length === 0 ? (
                    <p className="text-slate-400">No CCTV stream access records yet.</p>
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
                  Hardware Assignment &amp; Swap History ({assignments.length})
                </h3>
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1 text-xs">
                  {assignments.length === 0 ? (
                    <p className="text-slate-400">No device assignments logged yet.</p>
                  ) : (
                    assignments.map((a) => (
                      <div
                        key={a.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold">
                            {a.vehicleCode} ← {a.deviceType.toUpperCase()}{' '}
                            {a.deviceIdentifier}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            By {a.assignedBy}
                            {a.unassignedAt
                              ? ` · Unassigned (${a.replaceReason || 'replaced'})`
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
