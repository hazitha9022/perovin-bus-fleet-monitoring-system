import { create } from 'zustand';
import type { Bus, Route } from '../types/bustrack';
import type {
  CctvAccessLogRecord,
  CctvQualityProfile,
  ConnectionEventRecord,
  DeviceAssignmentRecord,
  DeviceHealthLogRecord,
  GpsDeviceRecord,
  GpsNetworkType,
  GpsProtocolAdapterId,
  HardwareFleetSummary,
  MdvrDeviceRecord,
  MdvrProtocolType,
  RegisteredVehicleRecord,
  SystemOperatingMode,
} from '../types/hardware';
import { roadVehicleEngine } from '../engine/roadVehicleEngine';
import { resolveNearestSriLankaTown } from '../utils/geo';

function readStoredToken(): string | null {
  try {
    return sessionStorage.getItem('perovin_jwt_token');
  } catch {
    return null;
  }
}

async function apiFetch<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const token = readStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

interface HardwareStoreState {
  systemMode: SystemOperatingMode;
  modeLoaded: boolean;
  loading: boolean;
  lastError: string | null;

  overview: HardwareFleetSummary | null;
  vehicles: RegisteredVehicleRecord[];
  gpsDevices: GpsDeviceRecord[];
  mdvrDevices: MdvrDeviceRecord[];
  assignments: DeviceAssignmentRecord[];
  events: ConnectionEventRecord[];
  healthLogs: DeviceHealthLogRecord[];
  cctvAccessLogs: CctvAccessLogRecord[];

  cctvModalVehicleId: string | null;
  lastCreatedGpsSecret: { imei: string; plainAuthSecret: string } | null;
  provisionConfig: {
    provisionKey: string;
    lanIp: string;
    provisionPath: string;
    ingestPath: string;
    wifiUdpPort: number;
    recommendedIntervalMs: number;
  } | null;

  setSystemModeLocal: (mode: SystemOperatingMode) => void;
  setCctvModalVehicleId: (vehicleId: string | null) => void;
  clearCreatedGpsSecret: () => void;

  refreshMode: () => Promise<SystemOperatingMode>;
  refreshAll: () => Promise<void>;
  refreshLogs: () => Promise<void>;
  fetchProvisionConfig: () => Promise<void>;
  switchSystemMode: (mode: SystemOperatingMode) => Promise<void>;

  registerVehicle: (input: {
    vehicleCode: string;
    registrationNumber: string;
    model: string;
    routeId: string;
  }) => Promise<RegisteredVehicleRecord>;
  updateVehicle: (
    id: string,
    patch: { registrationNumber?: string; model?: string; routeId?: string }
  ) => Promise<void>;
  deleteVehicle: (id: string) => Promise<void>;

  registerGpsDevice: (input: {
    imei: string;
    manufacturer: string;
    model: string;
    protocol: GpsProtocolAdapterId;
    networkType?: GpsNetworkType;
    wifiSsid?: string;
    localIp?: string;
    simNumber?: string;
  }) => Promise<{ device: GpsDeviceRecord; plainAuthSecret: string }>;
  rotateGpsSecret: (gpsId: string) => Promise<string>;
  testGpsDevice: (
    gpsId: string
  ) => Promise<{ reachable: boolean; message: string; connectionStatus: string }>;
  claimGpsDevice: (input: {
    gpsRecordId: string;
    vehicleId?: string;
    vehicleCode?: string;
    registrationNumber?: string;
    model?: string;
    routeId?: string;
    replaceExisting?: boolean;
  }) => Promise<RegisteredVehicleRecord>;

  registerMdvrDevice: (input: {
    mdvrDeviceId: string;
    manufacturer: string;
    model: string;
    protocol: MdvrProtocolType;
    privateHost?: string;
    rtspPort?: number;
    apiBaseUrl?: string;
    username?: string;
    password?: string;
    channelLabels?: string[];
  }) => Promise<MdvrDeviceRecord>;
  updateMdvrChannels: (
    mdvrId: string,
    channels: Array<{
      channelNumber: 1 | 2 | 3 | 4;
      label?: string;
      enabled?: boolean;
      streamPath?: string;
      subStreamPath?: string;
      preferredQuality?: CctvQualityProfile;
    }>
  ) => Promise<void>;
  testMdvrChannel: (
    mdvrId: string,
    channelNumber: 1 | 2 | 3 | 4
  ) => Promise<{ reachable: boolean; details: string; status: string }>;

  assignDevice: (
    vehicleId: string,
    deviceType: 'gps' | 'mdvr',
    deviceRecordId: string,
    replaceExisting?: boolean,
    reason?: string
  ) => Promise<void>;
  unassignDevice: (
    vehicleId: string,
    deviceType: 'gps' | 'mdvr'
  ) => Promise<void>;

  applyRealtimeSnapshot: (
    vehicles: RegisteredVehicleRecord[],
    overview?: Partial<HardwareFleetSummary>
  ) => void;
  applyRealtimeVehicleUpdate: (
    vehicle: RegisteredVehicleRecord,
    summary?: Partial<HardwareFleetSummary>
  ) => void;
  applyOverviewCounts: (summary: Partial<HardwareFleetSummary>) => void;
}

export const useHardwareStore = create<HardwareStoreState>((set, get) => ({
  systemMode: 'demo',
  modeLoaded: false,
  loading: false,
  lastError: null,

  overview: null,
  vehicles: [],
  gpsDevices: [],
  mdvrDevices: [],
  assignments: [],
  events: [],
  healthLogs: [],
  cctvAccessLogs: [],

  cctvModalVehicleId: null,
  lastCreatedGpsSecret: null,
  provisionConfig: null,

  setSystemModeLocal: (systemMode) => set({ systemMode, modeLoaded: true }),
  setCctvModalVehicleId: (cctvModalVehicleId) => set({ cctvModalVehicleId }),
  clearCreatedGpsSecret: () => set({ lastCreatedGpsSecret: null }),

  fetchProvisionConfig: async () => {
    try {
      const cfg = await apiFetch<{
        provisionKey: string;
        lanIp: string;
        provisionPath: string;
        ingestPath: string;
        wifiUdpPort: number;
        recommendedIntervalMs: number;
      }>('/api/hardware/provision-config');
      set({ provisionConfig: cfg });
    } catch {
      // Viewer role cannot access fleet provision key
    }
  },

  refreshMode: async () => {
    const data = await apiFetch<{ mode: SystemOperatingMode }>(
      '/api/hardware/mode'
    );
    set({ systemMode: data.mode, modeLoaded: true });
    return data.mode;
  },

  refreshAll: async () => {
    set({ loading: true, lastError: null });
    try {
      const [overview, vehRes, gpsRes, mdvrRes, asgRes] = await Promise.all([
        apiFetch<HardwareFleetSummary>('/api/hardware/overview'),
        apiFetch<{ mode: SystemOperatingMode; vehicles: RegisteredVehicleRecord[] }>(
          '/api/hardware/vehicles'
        ),
        apiFetch<{ gpsDevices: GpsDeviceRecord[] }>('/api/hardware/gps-devices'),
        apiFetch<{ mdvrDevices: MdvrDeviceRecord[] }>('/api/hardware/mdvr-devices'),
        apiFetch<{ assignments: DeviceAssignmentRecord[] }>(
          '/api/hardware/assignments'
        ),
      ]);
      set({
        systemMode: overview.mode,
        modeLoaded: true,
        overview,
        vehicles: vehRes.vehicles,
        gpsDevices: gpsRes.gpsDevices,
        mdvrDevices: mdvrRes.mdvrDevices,
        assignments: asgRes.assignments,
        loading: false,
      });
    } catch (err) {
      set({
        loading: false,
        lastError: (err as Error).message,
      });
    }
  },

  refreshLogs: async () => {
    try {
      const [evtRes, healthRes] = await Promise.all([
        apiFetch<{ events: ConnectionEventRecord[] }>('/api/hardware/events'),
        apiFetch<{ logs: DeviceHealthLogRecord[] }>('/api/hardware/health-logs'),
      ]);
      let accessLogs: CctvAccessLogRecord[] = [];
      try {
        const aud = await apiFetch<{ logs: CctvAccessLogRecord[] }>(
          '/api/hardware/cctv/access-logs'
        );
        accessLogs = aud.logs;
      } catch {
        // Viewers do not hold admin audit list permissions
      }
      set({
        events: evtRes.events,
        healthLogs: healthRes.logs,
        cctvAccessLogs: accessLogs,
      });
    } catch {
      // handled cleanly
    }
  },

  switchSystemMode: async (mode) => {
    const res = await apiFetch<{
      mode: SystemOperatingMode;
      overview: HardwareFleetSummary;
    }>('/api/hardware/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
    set((s) => ({
      systemMode: res.mode,
      overview: s.overview ? { ...s.overview, ...res.overview, mode: res.mode } : null,
    }));
    await get().refreshAll();
  },

  registerVehicle: async (input) => {
    const res = await apiFetch<{ vehicle: RegisteredVehicleRecord }>(
      '/api/hardware/vehicles',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    await get().refreshAll();
    return res.vehicle;
  },

  updateVehicle: async (id, patch) => {
    await apiFetch(`/api/hardware/vehicles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    await get().refreshAll();
  },

  deleteVehicle: async (id) => {
    await apiFetch(`/api/hardware/vehicles/${id}`, { method: 'DELETE' });
    await get().refreshAll();
  },

  registerGpsDevice: async (input) => {
    const res = await apiFetch<{
      device: GpsDeviceRecord;
      plainAuthSecret: string;
    }>('/api/hardware/gps-devices', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    set({
      lastCreatedGpsSecret: {
        imei: res.device.imei,
        plainAuthSecret: res.plainAuthSecret,
      },
    });
    await get().refreshAll();
    return res;
  },

  rotateGpsSecret: async (gpsId) => {
    const res = await apiFetch<{
      device: GpsDeviceRecord;
      plainAuthSecret: string;
    }>(`/api/hardware/gps-devices/${gpsId}/rotate-secret`, {
      method: 'POST',
    });
    set({
      lastCreatedGpsSecret: {
        imei: res.device.imei,
        plainAuthSecret: res.plainAuthSecret,
      },
    });
    await get().refreshAll();
    return res.plainAuthSecret;
  },

  testGpsDevice: async (gpsId) => {
    const res = await apiFetch<{
      reachable: boolean;
      message: string;
      connectionStatus: string;
    }>(`/api/hardware/gps-devices/${gpsId}/test`, { method: 'POST' });
    await get().refreshAll();
    return res;
  },

  claimGpsDevice: async (input) => {
    const res = await apiFetch<{ vehicle: RegisteredVehicleRecord }>(
      '/api/hardware/gps/claim',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    await get().refreshAll();
    return res.vehicle;
  },

  registerMdvrDevice: async (input) => {
    const res = await apiFetch<{ mdvr: MdvrDeviceRecord }>(
      '/api/hardware/mdvr-devices',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    await get().refreshAll();
    return res.mdvr;
  },

  updateMdvrChannels: async (mdvrId, channels) => {
    await apiFetch(`/api/hardware/mdvr-devices/${mdvrId}/channels`, {
      method: 'PUT',
      body: JSON.stringify({ channels }),
    });
    await get().refreshAll();
  },

  testMdvrChannel: async (mdvrId, channelNumber) => {
    const res = await apiFetch<{
      reachable: boolean;
      details: string;
      status: string;
    }>(`/api/hardware/mdvr-devices/${mdvrId}/test-channel/${channelNumber}`, {
      method: 'POST',
    });
    await get().refreshAll();
    return res;
  },

  assignDevice: async (
    vehicleId,
    deviceType,
    deviceRecordId,
    replaceExisting = false,
    reason
  ) => {
    const endpoint = replaceExisting
      ? '/api/hardware/assignments/replace'
      : '/api/hardware/assignments';
    await apiFetch(endpoint, {
      method: 'POST',
      body: JSON.stringify({ vehicleId, deviceType, deviceRecordId, reason }),
    });
    await get().refreshAll();
  },

  unassignDevice: async (vehicleId, deviceType) => {
    await apiFetch('/api/hardware/assignments', {
      method: 'DELETE',
      body: JSON.stringify({ vehicleId, deviceType }),
    });
    await get().refreshAll();
  },

  applyRealtimeSnapshot: (vehicles, summary) => {
    for (const v of vehicles) {
      if (v.latestPosition) {
        roadVehicleEngine.ingestRealVehicleUpdate(v);
      }
    }
    set((s) => ({
      vehicles,
      overview: summary
        ? s.overview
          ? { ...s.overview, ...summary }
          : (summary as HardwareFleetSummary)
        : s.overview,
    }));
  },

  applyRealtimeVehicleUpdate: (vehicle, summary) => {
    if (vehicle.latestPosition) {
      roadVehicleEngine.ingestRealVehicleUpdate(vehicle);
    }
    set((s) => {
      const idx = s.vehicles.findIndex((x) => x.id === vehicle.id);
      const nextVehicles =
        idx >= 0
          ? s.vehicles.map((x, i) => (i === idx ? vehicle : x))
          : [...s.vehicles, vehicle];
      return {
        vehicles: nextVehicles,
        overview: summary && s.overview ? { ...s.overview, ...summary } : s.overview,
      };
    });
  },

  applyOverviewCounts: (summary) =>
    set((s) => ({
      overview: s.overview ? { ...s.overview, ...summary } : s.overview,
    })),
}));

/**
 * Projects ONLY registered physical vehicles carrying genuine GPS fixes into map Bus items.
 * Never fabricates coordinates for unassigned/unreported buses.
 */
export function projectRealVehiclesToMapBuses(
  vehicles: RegisteredVehicleRecord[],
  routes: Route[]
): Bus[] {
  const out: Bus[] = [];
  for (const v of vehicles) {
    const pos = v.latestPosition;
    if (!pos) continue;

    const route = routes.find((r) => r.id === v.routeId);
    const townMeta = resolveNearestSriLankaTown(pos.lat, pos.lng);
    const mappedStatus: Bus['status'] =
      pos.isStaleLastKnown || pos.movementStatus === 'offline'
        ? 'offline'
        : pos.movementStatus === 'moving'
          ? pos.speedKmh > 80
            ? 'overspeeding'
            : 'moving'
          : pos.movementStatus === 'idle'
            ? 'idle'
            : pos.movementStatus === 'stopped'
              ? 'parked'
              : 'offline';

    out.push({
      id: v.id,
      vehicleCode: v.vehicleCode,
      numberPlate: v.registrationNumber,
      model: v.model,
      driverId: null,
      driverName: 'Assigned Operator',
      driverPhone:
        v.gpsDevice?.networkType === 'wifi'
          ? `Wi-Fi${v.gpsDevice.wifiSsid ? `: ${v.gpsDevice.wifiSsid}` : ''}`
          : v.gpsDevice?.simNumber || '—',
      imei: pos.imei,
      mdvrDeviceId: v.mdvrDevice?.mdvrDeviceId || null,
      routeId: v.routeId,
      routeName: v.routeName,
      routeNumber: v.routeNumber,
      startTown: route?.startTown || 'Origin',
      endTown: route?.endTown || 'Destination',
      province: townMeta.province,
      district: townMeta.district,
      currentTown: townMeta.name,
      status: mappedStatus,
      lat: pos.lat,
      lng: pos.lng,
      prevLat: pos.lat,
      prevLng: pos.lng,
      speedKmh: pos.speedKmh,
      maxSpeedTodayKmh: pos.speedKmh,
      speedLimitKmh: v.routeId === 'route-ex01' ? 100 : 75,
      heading: pos.heading,
      engineOn: pos.ignitionStatus,
      distanceTodayKm: pos.odometerKm ?? 0,
      lastUpdated: pos.serverTimestamp,
      gpsTimestamp: pos.gpsTimestamp,
      accuracyMeters: pos.accuracyMeters,
      signalQuality: pos.signalQuality,
      isStaleLastKnown: pos.isStaleLastKnown,
      progressAlongRoute: 0,
      prevProgressAlongRoute: 0,
      direction: 1,
      trackingMode: 'live_gps',
      dataSource: 'real_hardware',
      estimatedArrivalTime: pos.isStaleLastKnown ? 'Last Known' : 'Live GPS',
      fuelLevelLiters: 0,
      fuelTankCapacityLiters: 250,
      fuelLevelPct: 0,
      kmPerLiter: 0,
      engineRpm: pos.ignitionStatus ? 1200 : 0,
      coolantTempC: 0,
      driverSafetyScore: 100,
      overspeedCountWeek: 0,
      harshBrakingCountWeek: 0,
      excessiveIdleMinsWeek: 0,
      odometerKm: pos.odometerKm ?? 0,
      lastServiceKm: 0,
      nextServiceDueKm: 10000,
      serviceStatus: 'ok',
      workshopLocation: 'LAL Homagama Main Workshop',
    });
  }
  return out;
}
