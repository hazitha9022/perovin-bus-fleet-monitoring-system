import { useMemo } from 'react';
import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  DEMO_USERS,
  SEED_ALERTS,
  SEED_BUSES,
  SEED_DISPATCH_MESSAGES,
  SEED_DRIVERS,
  SEED_GEOFENCES,
  SEED_ROUTES,
  SEED_TRIPS,
  SEED_WEATHER_CITIES,
  computeSafetyScore,
} from '../data/seedData';
import type {
  Alert,
  AlertType,
  AuthUser,
  Bus,
  BusStatus,
  CityWeather,
  DispatchMessage,
  Driver,
  Geofence,
  MainMenuTab,
  MapLayerStyle,
  MapOverlaySettings,
  Route,
  StreetViewTarget,
  Trip,
  VehicleTrackingMode,
} from '../types/bustrack';
import type { SupportedLang } from '../i18n/translations';
import {
  roadVehicleEngine,
  type RoadKinematicsState,
} from '../engine/roadVehicleEngine';
import {
  projectRealVehiclesToMapBuses,
  useHardwareStore,
} from './useHardwareStore';
import type {
  HardwareFleetSummary,
  RegisteredVehicleRecord,
  SystemOperatingMode,
} from '../types/hardware';
import {
  SRI_LANKA_CENTER,
  formatSriLankaPlate,
  interpolateAlongPolyline,
  resolveNearestSriLankaTown,
} from '../utils/geo';

export interface ToastNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'critical' | 'success';
  busId?: string;
  timestamp: number;
}

interface LALStoreState {
  currentUser: AuthUser | null;
  authToken: string | null;
  authError: string | null;
  isAuthenticated: boolean;

  users: AuthUser[];
  buses: Bus[];
  drivers: Driver[];
  routes: Route[];
  geofences: Geofence[];
  alerts: Alert[];
  trips: Trip[];

  activeMenuTab: MainMenuTab;
  theme: 'light' | 'dark';
  mapLayer: MapLayerStyle;
  mapOverlays: MapOverlaySettings;
  lang: SupportedLang;
  socketConnected: boolean;
  showAlertsDrawer: boolean;
  showLeftPanel: boolean;
  showCommandPalette: boolean;
  shareModalBusId: string | null;
  streetViewTarget: StreetViewTarget | null;
  googleMapsApiKey: string;
  alertSoundEnabled: boolean;

  weatherCities: CityWeather[];
  selectedWeatherCity: string;
  dispatchMessages: DispatchMessage[];

  selectedBusId: string | null;
  followBusId: string | null;
  mapCenter: [number, number];
  mapZoom: number;

  searchQuery: string;
  filterStatus: BusStatus | 'all';

  playbackActive: boolean;
  playbackTripId: string;
  playbackIndex: number;
  playbackPlaying: boolean;
  playbackSpeed: 1 | 2 | 5 | 10;

  toasts: ToastNotification[];

  loginWithUser: (userId: string) => Promise<void>;
  loginWithCredentials: (identifier: string, password?: string) => Promise<boolean>;
  logout: () => void;

  setActiveMenuTab: (tab: MainMenuTab) => void;
  toggleTheme: () => void;
  setMapLayer: (layer: MapLayerStyle) => void;
  toggleMapOverlay: (key: keyof MapOverlaySettings) => void;
  setLang: (lang: SupportedLang) => void;
  setShowAlertsDrawer: (open: boolean) => void;
  toggleLeftPanel: () => void;
  setShowLeftPanel: (open: boolean) => void;
  setShowCommandPalette: (open: boolean) => void;
  openShareModal: (busId: string) => void;
  closeShareModal: () => void;

  openStreetViewForBus: (busId: string) => void;
  openStreetViewAtPoint: (
    lat: number,
    lng: number,
    heading?: number,
    title?: string,
    subtitle?: string
  ) => void;
  closeStreetView: () => void;
  setGoogleMapsApiKey: (key: string) => void;

  cycleWeatherCity: () => void;
  setSelectedWeatherCity: (city: string) => void;
  refreshWeather: () => Promise<void>;
  sendDispatchMessage: (
    busId: string,
    message: string,
    priority?: 'routine' | 'advisory' | 'urgent'
  ) => void;
  toggleAlertSound: () => void;
  acknowledgeAllAlerts: () => void;
  addGeofence: (input: Omit<Geofence, 'id'>) => void;
  deleteGeofence: (id: string) => void;
  assignDriverToBus: (driverId: string, busId: string | null) => void;

  selectBus: (busId: string | null, flyTo?: boolean) => void;
  toggleSelectBus: (busId: string, flyTo?: boolean) => void;
  toggleFollowBus: (busId: string) => void;
  setBusTrackingMode: (busId: string, mode: VehicleTrackingMode) => void;
  simulateLiveGpsRoadPing: (busId: string) => void;
  changeBusRoute: (busId: string, routeId: string, startProgress?: number) => void;
  syncEngineTelemetry: (snapshots: Map<string, RoadKinematicsState>) => void;
  startBusPlayback: (busId: string) => void;
  stopBusPlayback: () => void;
  setMapView: (center: [number, number], zoom?: number) => void;
  setSearchQuery: (q: string) => void;
  setFilterStatus: (s: BusStatus | 'all') => void;

  setPlaybackIndex: (idx: number) => void;
  togglePlaybackPlaying: () => void;
  setPlaybackSpeed: (speed: 1 | 2 | 5 | 10) => void;

  acknowledgeAlert: (id: string) => void;
  triggerDemoAlert: (type: AlertType) => void;
  addToast: (t: Omit<ToastNotification, 'id' | 'timestamp'>) => void;
  dismissToast: (id: string) => void;

  // 4 Upgrade Actions
  triggerFuelTheftSimulation: (busId: string) => void;
  refuelBusTank: (busId: string) => void;
  completeWorkshopService: (busId: string) => void;
  recordHarshBrakingEvent: (busId: string) => void;

  addBus: (input: {
    numberPlate: string;
    model: string;
    routeId: string;
    imei: string;
    driverName?: string;
    driverPhone?: string;
  }) => void;
  deleteBus: (busId: string) => void;
  addDriver: (input: {
    name: string;
    phone: string;
    licenseNumber: string;
  }) => void;
  deleteDriver: (driverId: string) => void;
  simulateGpsIngest: (busId: string, speedKmh: number, ignition: boolean) => void;

  initRealtime: () => () => void;
}

const loadLocal = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const initialTheme = loadLocal<'light' | 'dark'>('lal_ui_theme_v2', 'light');
if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', initialTheme === 'dark');
}

let socketRef: Socket | null = null;

function saveStoredToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem('perovin_jwt_token', token);
    else sessionStorage.removeItem('perovin_jwt_token');
  } catch {
    // ignore storage limits
  }
}

function getStoredToken(): string | null {
  try {
    return sessionStorage.getItem('perovin_jwt_token');
  } catch {
    return null;
  }
}

function playControlRoomChime(severity: 'critical' | 'warning' | 'info') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = severity === 'critical' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(
      severity === 'critical' ? 880 : 660,
      ctx.currentTime
    );
    osc.frequency.exponentialRampToValueAtTime(
      severity === 'critical' ? 1174 : 880,
      ctx.currentTime + 0.14
    );
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 450);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export const useBusStore = create<LALStoreState>((set, get) => ({
  currentUser: DEMO_USERS[0],
  authToken: getStoredToken(),
  authError: null,
  isAuthenticated: true,

  users: DEMO_USERS,
  buses: SEED_BUSES,
  drivers: SEED_DRIVERS,
  routes: SEED_ROUTES,
  geofences: SEED_GEOFENCES,
  alerts: SEED_ALERTS,
  trips: SEED_TRIPS,

  activeMenuTab: 'map',
  theme: initialTheme,
  mapLayer: initialTheme === 'dark' ? 'google_dark' : 'google_light',
  mapOverlays: {
    showGeofences: false,
    showSpeedCorridors: false,
    showWeatherRadar: false,
    showAllFleetAtLowZoom: false,
    streetViewPegmanMode: false,
  },
  lang: loadLocal<SupportedLang>('lal_ui_lang', 'en'),
  socketConnected: false,
  showAlertsDrawer: false,
  showLeftPanel: false,
  showCommandPalette: false,
  shareModalBusId: null,
  streetViewTarget: null,
  googleMapsApiKey: loadLocal<string>(
    'lal_google_maps_api_key',
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || ''
  ),
  alertSoundEnabled: loadLocal<boolean>('lal_alert_sound', true),

  weatherCities: SEED_WEATHER_CITIES,
  selectedWeatherCity: 'Colombo',
  dispatchMessages: SEED_DISPATCH_MESSAGES,

  selectedBusId: null,
  followBusId: null,
  mapCenter: [7.76, 80.32],
  mapZoom: 8,

  searchQuery: '',
  filterStatus: 'all',

  playbackActive: false,
  playbackTripId: SEED_TRIPS[0].id,
  playbackIndex: 0,
  playbackPlaying: false,
  playbackSpeed: 2,

  toasts: [],

  loginWithUser: async (userId) => {
    set({ authError: null });
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        mode?: SystemOperatingMode;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        set({ authError: data.error || 'Demo access disabled in Real Hardware mode.' });
        return;
      }
      saveStoredToken(data.token);
      set({
        currentUser: data.user,
        authToken: data.token,
        isAuthenticated: true,
        authError: null,
      });
      if (socketRef) {
        socketRef.auth = { token: data.token };
        socketRef.disconnect().connect();
      }
      void useHardwareStore.getState().refreshAll();
    } catch {
      const user = get().users.find((u) => u.id === userId) || DEMO_USERS[0];
      if (useHardwareStore.getState().systemMode === 'demo') {
        set({ currentUser: user, isAuthenticated: true });
      } else {
        set({ authError: 'Authentication server unreachable.' });
      }
    }
  },

  loginWithCredentials: async (identifier, password = '') => {
    set({ authError: null });
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: AuthUser;
        mode?: SystemOperatingMode;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        set({ authError: data.error || 'Invalid email/phone or password.' });
        return false;
      }
      saveStoredToken(data.token);
      set({
        currentUser: data.user,
        authToken: data.token,
        isAuthenticated: true,
        authError: null,
      });
      if (data.mode) {
        useHardwareStore.getState().setSystemModeLocal(data.mode);
      }
      if (socketRef) {
        socketRef.auth = { token: data.token };
        socketRef.disconnect().connect();
      }
      void useHardwareStore.getState().refreshAll();
      return true;
    } catch {
      set({ authError: 'Network error while verifying credentials.' });
      return false;
    }
  },

  logout: () => {
    saveStoredToken(null);
    set({
      isAuthenticated: false,
      currentUser: null,
      authToken: null,
      authError: null,
    });
  },

  setActiveMenuTab: (activeMenuTab) => set({ activeMenuTab }),

  toggleTheme: () => {
    const curLayer = get().mapLayer;
    const next = get().theme === 'dark' ? 'light' : 'dark';
    const nextMapLayer: MapLayerStyle =
      curLayer === 'google_earth' || curLayer === 'google_satellite'
        ? curLayer
        : next === 'dark'
          ? 'google_dark'
          : 'google_light';
    try {
      localStorage.setItem('lal_ui_theme_v2', JSON.stringify(next));
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
    set({ theme: next, mapLayer: nextMapLayer });
  },

  setMapLayer: (mapLayer) => set({ mapLayer }),

  toggleMapOverlay: (key) =>
    set((s) => ({
      mapOverlays: {
        ...s.mapOverlays,
        [key]: !s.mapOverlays[key],
      },
    })),

  setLang: (lang) => {
    try {
      localStorage.setItem('lal_ui_lang', JSON.stringify(lang));
    } catch {
      // ignore
    }
    set({ lang });
  },

  setShowAlertsDrawer: (showAlertsDrawer) => set({ showAlertsDrawer }),
  toggleLeftPanel: () => set((s) => ({ showLeftPanel: !s.showLeftPanel })),
  setShowLeftPanel: (showLeftPanel) => set({ showLeftPanel }),
  setShowCommandPalette: (showCommandPalette) => set({ showCommandPalette }),
  openShareModal: (busId) => set({ shareModalBusId: busId }),
  closeShareModal: () => set({ shareModalBusId: null }),

  openStreetViewForBus: (busId) => {
    const state = get();
    const realVeh = useHardwareStore
      .getState()
      .vehicles.find((v) => v.id === busId);
    const bus = state.buses.find((b) => b.id === busId);
    const routeId = realVeh?.routeId || bus?.routeId;
    const route = state.routes.find((r) => r.id === routeId);
    const startCoord = route?.path?.[0];
    const endCoord = route?.path?.[route.path.length - 1];

    const lat = realVeh?.latestPosition?.lat ?? bus?.lat ?? 6.9344;
    const lng = realVeh?.latestPosition?.lng ?? bus?.lng ?? 79.8528;
    const heading = realVeh?.latestPosition?.heading ?? bus?.heading ?? 0;
    const plate = realVeh?.registrationNumber || bus?.numberPlate || busId;
    const town = bus?.currentTown || resolveNearestSriLankaTown(lat, lng).name;

    set({
      streetViewTarget: {
        lat,
        lng,
        heading,
        title: `${plate} — Live Highway View`,
        subtitle: `${town} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        busId,
        speedKmh: realVeh?.latestPosition?.speedKmh ?? bus?.speedKmh ?? 0,
        routeLabel:
          realVeh?.routeName ||
          (bus ? `${bus.startTown} → ${bus.endTown}` : undefined),
        startLat: startCoord?.[0],
        startLng: startCoord?.[1],
        endLat: endCoord?.[0],
        endLng: endCoord?.[1],
      },
    });
  },

  openStreetViewAtPoint: (lat, lng, heading = 0, title, subtitle) => {
    const town = resolveNearestSriLankaTown(lat, lng);
    set({
      streetViewTarget: {
        lat,
        lng,
        heading,
        title: title || `${town.name}`,
        subtitle:
          subtitle ||
          `${town.district} District, ${town.province} Province (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      },
      mapOverlays: {
        ...get().mapOverlays,
        streetViewPegmanMode: false,
      },
    });
  },

  closeStreetView: () => set({ streetViewTarget: null }),

  setGoogleMapsApiKey: (key) => {
    const trimmed = key.trim();
    try {
      localStorage.setItem('lal_google_maps_api_key', JSON.stringify(trimmed));
    } catch {
      // ignore
    }
    set({ googleMapsApiKey: trimmed });
    get().addToast({
      title: trimmed
        ? 'Google Maps API Key Saved'
        : 'Switched to Keyless Google Embed Mode',
      message: trimmed
        ? '360° Interactive WebGL Google Street View Panorama enabled.'
        : 'Using built-in Google Maps & Google Earth live embeds.',
      type: 'success',
    });
  },

  cycleWeatherCity: () => {
    const { weatherCities, selectedWeatherCity } = get();
    if (weatherCities.length === 0) return;
    const idx = weatherCities.findIndex((c) => c.city === selectedWeatherCity);
    const next = weatherCities[(idx + 1) % weatherCities.length];
    set({ selectedWeatherCity: next.city });
  },

  setSelectedWeatherCity: (selectedWeatherCity) => set({ selectedWeatherCity }),

  refreshWeather: async () => {
    try {
      const res = await fetch('/api/weather/sri-lanka');
      if (!res.ok) return;
      const data = (await res.json()) as { cities?: CityWeather[] };
      if (Array.isArray(data.cities) && data.cities.length > 0) {
        set({ weatherCities: data.cities });
      }
    } catch {
      // fallback to seeded regional telemetry silently
    }
  },

  sendDispatchMessage: (busId, message, priority = 'routine') => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const state = get();
    const bus = state.buses.find((b) => b.id === busId);
    const realVeh = useHardwareStore
      .getState()
      .vehicles.find((v) => v.id === busId);
    const plate = realVeh?.registrationNumber || bus?.numberPlate || busId;
    const driverName = bus?.driverName || 'Assigned Operator';
    const sender = state.currentUser?.name || 'Fleet Control Room';

    const msg: DispatchMessage = {
      id: `dsp-${Date.now()}`,
      busId,
      numberPlate: plate,
      driverName,
      priority,
      message: trimmed,
      timestamp: new Date().toISOString(),
      status: 'delivered',
      sender,
    };

    set((s) => ({
      dispatchMessages: [msg, ...s.dispatchMessages].slice(0, 50),
    }));

    fetch('/api/dispatch/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(state.authToken ? { Authorization: `Bearer ${state.authToken}` } : {}),
      },
      body: JSON.stringify(msg),
    }).catch(() => {});

    get().addToast({
      title: `Dispatch Sent → ${plate}`,
      message: `${driverName}: "${trimmed.slice(0, 58)}${trimmed.length > 58 ? '…' : ''}"`,
      type: priority === 'urgent' ? 'critical' : 'success',
      busId,
    });
  },

  toggleAlertSound: () => {
    const next = !get().alertSoundEnabled;
    try {
      localStorage.setItem('lal_alert_sound', JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ alertSoundEnabled: next });
  },

  acknowledgeAllAlerts: () => {
    set((s) => ({
      alerts: s.alerts.map((a) => ({ ...a, acknowledged: true })),
    }));
    get().addToast({
      title: 'All Fleet Alerts Cleared',
      message: 'Incident queue marked as acknowledged.',
      type: 'success',
    });
  },

  addGeofence: (input) => {
    const newGeo: Geofence = {
      ...input,
      id: `geo-${Date.now()}`,
    };
    set((s) => ({ geofences: [newGeo, ...s.geofences] }));
    get().addToast({
      title: `Geofence Created: ${newGeo.name}`,
      message: `${(newGeo.radiusMeters / 1000).toFixed(1)} km ${newGeo.type.toUpperCase()} zone active in ${newGeo.district}.`,
      type: 'success',
    });
  },

  deleteGeofence: (id) =>
    set((s) => ({ geofences: s.geofences.filter((g) => g.id !== id) })),

  assignDriverToBus: (driverId, busId) => {
    const drv = get().drivers.find((d) => d.id === driverId);
    if (!drv) return;
    set((s) => ({
      drivers: s.drivers.map((d) => {
        if (d.id === driverId) return { ...d, assignedBusId: busId };
        if (busId && d.assignedBusId === busId) return { ...d, assignedBusId: null };
        return d;
      }),
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              driverId: drv.id,
              driverName: drv.name,
              driverPhone: drv.phone,
              driverSafetyScore: drv.safetyScore,
            }
          : b
      ),
    }));
    const bus = get().buses.find((b) => b.id === busId);
    get().addToast({
      title: bus ? `Assigned ${drv.name} → ${bus.numberPlate}` : `Unassigned ${drv.name}`,
      message: bus
        ? `Scorecard (${drv.safetyScore}/100) linked to ${bus.routeName}.`
        : 'Driver moved to standby roster.',
      type: 'info',
    });
  },

  selectBus: (busId, flyTo = false) => {
    if (!busId) {
      set({ selectedBusId: null, followBusId: null, playbackActive: false });
      return;
    }
    const realVeh = useHardwareStore
      .getState()
      .vehicles.find((v) => v.id === busId);
    const demoTarget = get().buses.find((b) => b.id === busId);
    const lat = realVeh?.latestPosition?.lat ?? demoTarget?.lat;
    const lng = realVeh?.latestPosition?.lng ?? demoTarget?.lng;
    if (typeof lat === 'number' && typeof lng === 'number' && flyTo) {
      set({
        selectedBusId: busId,
        playbackActive: false,
        mapCenter: [lat, lng],
        mapZoom: Math.max(get().mapZoom, 13),
      });
    } else {
      set({ selectedBusId: busId, playbackActive: false });
    }
  },

  toggleSelectBus: (busId, flyTo = false) => {
    if (get().selectedBusId === busId) {
      set({ selectedBusId: null, followBusId: null, playbackActive: false });
    } else {
      get().selectBus(busId, flyTo);
    }
  },

  toggleFollowBus: (busId) => {
    const current = get().followBusId;
    if (current === busId) {
      set({ followBusId: null });
    } else {
      const kin = roadVehicleEngine.getKinematics(busId);
      const realVeh = useHardwareStore
        .getState()
        .vehicles.find((v) => v.id === busId);
      const bus = get().buses.find((b) => b.id === busId);
      const targetLat =
        kin?.lat ?? realVeh?.latestPosition?.lat ?? bus?.lat ?? 7.12;
      const targetLng =
        kin?.lng ?? realVeh?.latestPosition?.lng ?? bus?.lng ?? 80.12;
      const plate =
        realVeh?.registrationNumber || bus?.numberPlate || busId;
      const routeTitle =
        realVeh?.routeName || bus?.routeName || 'Sri Lanka Route';
      set({
        followBusId: busId,
        selectedBusId: busId,
        playbackActive: false,
        mapCenter: [targetLat, targetLng],
        mapZoom: Math.max(get().mapZoom, 15),
      });
      get().addToast({
        title: `Following 3D Coach ${plate}`,
        message: `Camera locked onto ${plate} along ${routeTitle}.`,
        type: 'info',
        busId,
      });
    }
  },

  setBusTrackingMode: (busId, mode) => {
    roadVehicleEngine.setBusMode(busId, mode);
    set((s) => ({
      buses: s.buses.map((b) =>
        b.id === busId ? { ...b, trackingMode: mode } : b
      ),
    }));
    const bus = get().buses.find((b) => b.id === busId);
    if (bus) {
      get().addToast({
        title:
          mode === 'live_gps'
            ? `Mode B: Live GPS Road-Snapping (${bus.numberPlate})`
            : `Mode A: Road Simulation Active (${bus.numberPlate})`,
        message:
          mode === 'live_gps'
            ? 'Incoming GPS fixes now snap perpendicularly to exact road segments.'
            : 'Real-time physics simulation driving along Sri Lankan roads.',
        type: 'info',
        busId,
      });
    }
  },

  simulateLiveGpsRoadPing: (busId) => {
    const bus = get().buses.find((b) => b.id === busId);
    if (!bus) return;
    if (bus.trackingMode !== 'live_gps') {
      roadVehicleEngine.setBusMode(busId, 'live_gps');
    }
    const snapped = roadVehicleEngine.triggerSampleLiveGpsFix(busId);
    if (snapped) {
      fetch('/api/gps/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imei: bus.imei,
          lat: snapped.lat,
          lng: snapped.lng,
          speed: 58,
          heading: Math.round(snapped.heading),
          ignition: true,
          timestamp: new Date().toISOString(),
        }),
      }).catch(() => {});

      set((s) => ({
        buses: s.buses.map((b) =>
          b.id === busId
            ? {
                ...b,
                trackingMode: 'live_gps',
                status: 'moving',
                engineOn: true,
              }
            : b
        ),
      }));

      get().addToast({
        title: `GPS Fix Road-Snapped (${bus.numberPlate})`,
        message: `GPS fix projected onto route polyline (${snapped.distanceOffRoadMeters}m correction).`,
        type: 'success',
        busId,
      });
    }
  },

  changeBusRoute: (busId, routeId, startProgress = 0.04) => {
    const route = get().routes.find((r) => r.id === routeId);
    if (!route) return;

    roadVehicleEngine.assignBusRoute(busId, routeId, startProgress);
    const kin = roadVehicleEngine.getKinematics(busId);
    const pos = kin || interpolateAlongPolyline(route.path, startProgress, 1);

    set((s) => ({
      ...(s.followBusId === busId || s.selectedBusId === busId
        ? { mapCenter: [pos.lat, pos.lng] as [number, number] }
        : {}),
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              routeId: route.id,
              routeName: route.name,
              routeNumber: route.routeNumber,
              startTown: route.startTown,
              endTown: route.endTown,
              progressAlongRoute: startProgress,
              direction: 1,
              lat: pos.lat,
              lng: pos.lng,
              totalRouteKm: route.distanceKm,
              distanceTodayKm: kin?.travelledKm ?? 4.5,
              remainingDistanceKm: kin?.remainingKm ?? route.distanceKm,
              etaMinutes: kin?.etaMinutes ?? 95,
              estimatedArrivalTime: kin?.estimatedArrivalTime ?? 'Soon',
            }
          : b
      ),
    }));
  },

  syncEngineTelemetry: (snapshots) =>
    set((state) => {
      if (snapshots.size === 0) return state;
      const now = Date.now();
      let changed = false;

      const nextBuses = state.buses.map((b) => {
        const snap = snapshots.get(b.id);
        if (!snap) return b;
        const nextSpeed = Math.round(snap.speedKmh);
        if (
          Math.abs(snap.lat - b.lat) < 1e-6 &&
          Math.abs(snap.lng - b.lng) < 1e-6 &&
          nextSpeed === b.speedKmh &&
          b.trackingMode === snap.mode
        ) {
          return b;
        }
        changed = true;
        const townMeta = resolveNearestSriLankaTown(snap.lat, snap.lng);
        return {
          ...b,
          prevLat: b.lat,
          prevLng: b.lng,
          prevProgressAlongRoute: b.progressAlongRoute,
          progressAlongRoute: snap.progress,
          direction: snap.direction,
          lat: snap.lat,
          lng: snap.lng,
          heading: Math.round(snap.headingDeg),
          speedKmh: nextSpeed,
          distanceTodayKm: snap.travelledKm,
          totalRouteKm: snap.totalRouteKm,
          remainingDistanceKm: snap.remainingKm,
          etaMinutes: snap.etaMinutes,
          estimatedArrivalTime: snap.estimatedArrivalTime,
          trackingMode: snap.mode,
          isStoppedAtStation: snap.isStoppedAtStation,
          currentTown: townMeta.name,
          province: townMeta.province,
          district: townMeta.district,
          lastUpdated: now,
        };
      });

      return changed ? { buses: nextBuses } : state;
    }),

  startBusPlayback: (busId) => {
    const bus = get().buses.find((b) => b.id === busId);
    const route = bus
      ? get().routes.find((r) => r.id === bus.routeId)
      : get().routes[0];

    let trip = get().trips.find(
      (t) => t.busId === busId && t.routeId === route?.id
    );
    if (!trip && bus && route) {
      const pts = [];
      const count = 48;
      const startMs = Date.now() - 2 * 3600 * 1000;
      for (let i = 0; i <= count; i++) {
        const p = i / count;
        const pos = interpolateAlongPolyline(route.path, p, 1);
        const townMeta = resolveNearestSriLankaTown(pos.lat, pos.lng);
        pts.push({
          lat: pos.lat,
          lng: pos.lng,
          speedKmh: i % 12 === 0 ? 0 : 54 + ((i * 3) % 18),
          heading: Math.round(pos.heading),
          progress: p,
          timestamp: new Date(startMs + i * 150 * 1000).toISOString(),
          town: townMeta.name,
          isStopPoint: i % 12 === 0,
        });
      }
      trip = {
        id: `trip-gen-${bus.id}-${route.id}`,
        busId: bus.id,
        numberPlate: bus.numberPlate,
        model: bus.model,
        routeId: route.id,
        routeName: route.name,
        driverName: bus.driverName,
        date: new Date().toISOString().slice(0, 10),
        startTime: '06:30 AM',
        endTime: 'Now',
        distanceKm: route.distanceKm,
        avgSpeedKmh: 56,
        maxSpeedKmh: bus.maxSpeedTodayKmh,
        pathHistory: pts,
      };
      set((s) => ({ trips: [...s.trips, trip!] }));
    }

    if (trip) {
      set({
        activeMenuTab: 'map',
        selectedBusId: busId,
        followBusId: null,
        playbackActive: true,
        playbackTripId: trip.id,
        playbackIndex: 0,
        playbackPlaying: true,
        mapCenter: [trip.pathHistory[0].lat, trip.pathHistory[0].lng],
        mapZoom: 11,
      });
    }
  },

  stopBusPlayback: () => {
    const bus = get().buses.find((b) => b.id === get().selectedBusId);
    set({
      playbackActive: false,
      playbackPlaying: false,
      mapCenter: bus ? [bus.lat, bus.lng] : SRI_LANKA_CENTER,
      mapZoom: bus ? 10 : 8,
    });
  },

  setMapView: (mapCenter, mapZoom) =>
    set((s) => ({ mapCenter, mapZoom: mapZoom ?? s.mapZoom })),

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setFilterStatus: (filterStatus) => set({ filterStatus }),

  setPlaybackIndex: (playbackIndex) => set({ playbackIndex }),
  togglePlaybackPlaying: () =>
    set((s) => ({ playbackPlaying: !s.playbackPlaying })),
  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),

  acknowledgeAlert: (id) =>
    set((s) => ({
      alerts: s.alerts.map((a) =>
        a.id === id ? { ...a, acknowledged: true } : a
      ),
    })),

  triggerDemoAlert: (type) => {
    const bus = get().buses[0];
    if (!bus) return;
    const titles: Record<AlertType, string> = {
      overspeed: `${bus.numberPlate} Overspeeding (${bus.speedLimitKmh + 16} km/h)`,
      device_offline: `${bus.numberPlate} Offline (Weak Signal)`,
      geofence_enter: `${bus.numberPlate} Reached Town Checkpoint`,
      fuel_theft: `Ultrasonic Fuel Theft Drop: ${bus.numberPlate} (-22L)`,
      service_due: `10,000 km Service Interval Reached: ${bus.numberPlate}`,
      harsh_braking: `Hill-Country Harsh Braking: ${bus.numberPlate}`,
    };
    const newAlert: Alert = {
      id: `alt-${Date.now()}`,
      type,
      severity:
        type === 'overspeed' || type === 'fuel_theft' ? 'critical' : 'warning',
      busId: bus.id,
      numberPlate: bus.numberPlate,
      title: titles[type],
      message: `Recorded near ${bus.currentTown}.`,
      town: bus.currentTown,
      timestamp: new Date().toISOString(),
      acknowledged: false,
      lat: bus.lat,
      lng: bus.lng,
    };
    set((s) => ({ alerts: [newAlert, ...s.alerts] }));
    if (get().alertSoundEnabled) {
      playControlRoomChime(newAlert.severity);
    }
    get().addToast({
      title: newAlert.title,
      message: newAlert.message,
      type:
        type === 'overspeed' || type === 'fuel_theft' ? 'critical' : 'warning',
      busId: bus.id,
    });
  },

  addToast: (t) => {
    const item: ToastNotification = {
      ...t,
      id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    set((s) => ({ toasts: [item, ...s.toasts].slice(0, 3) }));
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  // UPGRADE 1: Ultrasonic Fuel Sensor Theft Detection
  triggerFuelTheftSimulation: (busId) => {
    const bus = get().buses.find((b) => b.id === busId);
    if (!bus) return;
    const drop = 22;
    const nextLiters = Math.max(15, bus.fuelLevelLiters - drop);
    const nextPct = Math.round((nextLiters / bus.fuelTankCapacityLiters) * 100);

    const alert: Alert = {
      id: `alt-fuel-${Date.now()}`,
      type: 'fuel_theft',
      severity: 'critical',
      busId: bus.id,
      numberPlate: bus.numberPlate,
      title: `Sudden Fuel Drop Detected: ${bus.numberPlate} (-${drop}L)`,
      message: `Ultrasonic sensor on ${bus.model} detected a ${drop}L fuel drop near ${bus.currentTown}.`,
      town: bus.currentTown,
      timestamp: new Date().toISOString(),
      acknowledged: false,
      lat: bus.lat,
      lng: bus.lng,
    };

    set((s) => ({
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              fuelLevelLiters: nextLiters,
              fuelLevelPct: nextPct,
              fuelTheftDetected: true,
              fuelDropLiters: (b.fuelDropLiters || 0) + drop,
            }
          : b
      ),
      alerts: [alert, ...s.alerts],
    }));

    get().addToast({
      title: alert.title,
      message: alert.message,
      type: 'critical',
      busId,
    });
  },

  refuelBusTank: (busId) => {
    set((s) => ({
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              fuelLevelLiters: 240,
              fuelLevelPct: 96,
              fuelTheftDetected: false,
              fuelDropLiters: 0,
            }
          : b
      ),
    }));
    const bus = get().buses.find((b) => b.id === busId);
    get().addToast({
      title: `Tank Refueled: ${bus?.numberPlate}`,
      message: 'Ultrasonic fuel sensor calibrated to 240L (96%).',
      type: 'success',
    });
  },

  // UPGRADE 2: Automated Driver Behavior Scorecard Event
  recordHarshBrakingEvent: (busId) => {
    const bus = get().buses.find((b) => b.id === busId);
    if (!bus) return;
    const nextBraking = bus.harshBrakingCountWeek + 1;
    const nextScore = computeSafetyScore(
      bus.overspeedCountWeek,
      nextBraking,
      bus.excessiveIdleMinsWeek
    );

    set((s) => ({
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              harshBrakingCountWeek: nextBraking,
              driverSafetyScore: nextScore,
            }
          : b
      ),
      drivers: s.drivers.map((d) =>
        d.assignedBusId === busId
          ? {
              ...d,
              harshBrakingCountWeek: nextBraking,
              safetyScore: nextScore,
            }
          : d
      ),
    }));

    get().addToast({
      title: `Hill-Country Harsh Braking Logged (${bus.numberPlate})`,
      message: `Driver ${bus.driverName} weekly safety score updated to ${nextScore}/100.`,
      type: 'warning',
      busId,
    });
  },

  // UPGRADE 3: Odometer 10,000 km Workshop Service Completion
  completeWorkshopService: (busId) => {
    const bus = get().buses.find((b) => b.id === busId);
    if (!bus) return;

    set((s) => ({
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              lastServiceKm: b.odometerKm,
              nextServiceDueKm: b.odometerKm + 10000,
              serviceStatus: 'ok',
              oilLifePct: 100,
              brakePadWearPct: 96,
              healthScore: 95,
              predictedFailureRisk: 'low',
              dtcCodes: [],
            }
          : b
      ),
    }));

    get().addToast({
      title: `10,000 km Service Logged (${bus.numberPlate})`,
      message: `Serviced at ${bus.workshopLocation}. Next due at ${(
        bus.odometerKm + 10000
      ).toLocaleString()} km.`,
      type: 'success',
      busId,
    });
  },

  addBus: (input) => {
    const state = get();
    const route =
      state.routes.find((r) => r.id === input.routeId) || state.routes[0];
    const pos = interpolateAlongPolyline(route.path, 0.15, 1);
    const townMeta = resolveNearestSriLankaTown(pos.lat, pos.lng);

    const newBus: Bus = {
      id: `lal-bus-${Date.now()}`,
      numberPlate: formatSriLankaPlate(input.numberPlate),
      model: input.model,
      driverId: null,
      driverName: input.driverName || 'Sunil Shantha',
      driverPhone: input.driverPhone || '+94 77 220 4500',
      imei:
        input.imei ||
        `35963210${Math.floor(1000000 + Math.random() * 8999999)}`,
      routeId: route.id,
      routeName: route.name,
      routeNumber: route.routeNumber,
      startTown: route.startTown,
      endTown: route.endTown,
      province: townMeta.province,
      district: townMeta.district,
      currentTown: townMeta.name,
      status: 'moving',
      lat: pos.lat,
      lng: pos.lng,
      prevLat: pos.lat,
      prevLng: pos.lng,
      speedKmh: 58,
      maxSpeedTodayKmh: 68,
      speedLimitKmh: 75,
      heading: Math.round(pos.heading),
      engineOn: true,
      distanceTodayKm: 24.5,
      lastUpdated: Date.now(),
      progressAlongRoute: 0.15,
      prevProgressAlongRoute: 0.15,
      direction: 1,
      fuelLevelLiters: 210,
      fuelTankCapacityLiters: 250,
      fuelLevelPct: 84,
      kmPerLiter: route.avgKmPerLiter,
      engineRpm: 1580,
      coolantTempC: 85,
      driverSafetyScore: 94,
      overspeedCountWeek: 0,
      harshBrakingCountWeek: 1,
      excessiveIdleMinsWeek: 10,
      odometerKm: 12400,
      lastServiceKm: 10000,
      nextServiceDueKm: 20000,
      serviceStatus: 'ok',
      workshopLocation: 'LAL Homagama Main Workshop',
    };

    set((s) => ({
      buses: [newBus, ...s.buses],
      selectedBusId: newBus.id,
    }));

    get().addToast({
      title: `Bus ${newBus.numberPlate} Added`,
      message: `Ultrasonic fuel sensor & CAN-Bus active on ${route.name}.`,
      type: 'success',
      busId: newBus.id,
    });
  },

  deleteBus: (busId) =>
    set((s) => ({
      buses: s.buses.filter((b) => b.id !== busId),
      selectedBusId: s.selectedBusId === busId ? null : s.selectedBusId,
    })),

  addDriver: (input) => {
    const newDriver: Driver = {
      id: `lal-drv-${Date.now()}`,
      name: input.name,
      phone: input.phone,
      licenseNumber: input.licenseNumber,
      assignedBusId: null,
      safetyScore: 96,
      overspeedCountWeek: 0,
      harshBrakingCountWeek: 0,
      harshCorneringCountWeek: 0,
      excessiveIdleMinsWeek: 8,
      hillCountryRoute: 'A1 Kadugannawa Pass',
    };
    set((s) => ({ drivers: [newDriver, ...s.drivers] }));
    get().addToast({
      title: 'Driver Added',
      message: `${newDriver.name} enrolled in automated behavior scorecard.`,
      type: 'success',
    });
  },

  deleteDriver: (driverId) =>
    set((s) => ({ drivers: s.drivers.filter((d) => d.id !== driverId) })),

  simulateGpsIngest: (busId, speedKmh, ignition) => {
    const bus = get().buses.find((b) => b.id === busId);
    if (!bus) return;
    fetch('/api/gps/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imei: bus.imei,
        lat: bus.lat,
        lng: bus.lng,
        speed: speedKmh,
        heading: bus.heading,
        ignition,
        timestamp: new Date().toISOString(),
      }),
    }).catch(() => {});

    const nextStatus: BusStatus = !ignition
      ? 'parked'
      : speedKmh === 0
        ? 'idle'
        : speedKmh > bus.speedLimitKmh
          ? 'overspeeding'
          : 'moving';

    set((s) => ({
      buses: s.buses.map((b) =>
        b.id === busId
          ? {
              ...b,
              speedKmh,
              engineOn: ignition,
              status: nextStatus,
              lastUpdated: Date.now(),
            }
          : b
      ),
    }));

    get().addToast({
      title: `CAN-Bus / GPS Packet Sent (${bus.numberPlate})`,
      message: `Speed: ${speedKmh} km/h • Engine: ${ignition ? 'ON' : 'OFF'}`,
      type: speedKmh > bus.speedLimitKmh ? 'critical' : 'success',
      busId,
    });
  },

  initRealtime: () => {
    const existingToken = getStoredToken();
    const socket = io({
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      auth: { token: existingToken || undefined },
    });
    socketRef = socket;

    const bootstrapSession = async () => {
      try {
        const mode = await useHardwareStore.getState().refreshMode();
        const curToken = getStoredToken();
        if (curToken) {
          const meRes = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${curToken}` },
          });
          if (meRes.ok) {
            const me = (await meRes.json()) as { user: AuthUser };
            set({ currentUser: me.user, authToken: curToken, isAuthenticated: true });
            socket.auth = { token: curToken };
            await useHardwareStore.getState().refreshAll();
            return;
          }
          saveStoredToken(null);
        }

        if (mode === 'real_hardware') {
          set({ isAuthenticated: false, currentUser: null, authToken: null });
        } else {
          // Demo mode mints a scoped Demo JWT automatically on first load so Hardware/CCTV modals also carry valid audit tokens
          await get().loginWithUser(DEMO_USERS[0].id);
        }
      } catch {
        // Offline / unit-test context keeps Demo store resilient
      }
    };
    void bootstrapSession();
    void get().refreshWeather();
    const weatherTimer = setInterval(() => {
      void get().refreshWeather();
    }, 5 * 60 * 1000);

    socket.on('connect', () => set({ socketConnected: true }));
    socket.on('disconnect', () => set({ socketConnected: false }));

    socket.on('bus:location', () => {
      // Demo mode trajectory & 60fps simulation are driven seamlessly by roadVehicleEngine
    });

    socket.on('bus:status', (payload: Bus) => {
      if (!payload?.id || useHardwareStore.getState().systemMode !== 'demo') return;
      const target = get().buses.find((b) => b.id === payload.id);
      if (target && target.trackingMode === 'live_gps') {
        roadVehicleEngine.ingestLiveGpsForBus(
          payload.id,
          payload.lat,
          payload.lng,
          payload.speedKmh,
          payload.heading
        );
      }
    });

    socket.on(
      'real:hardware:snapshot',
      (payload: {
        mode: SystemOperatingMode;
        vehicles: RegisteredVehicleRecord[];
        summary: Partial<HardwareFleetSummary>;
      }) => {
        if (!payload) return;
        useHardwareStore.getState().setSystemModeLocal(payload.mode);
        useHardwareStore
          .getState()
          .applyRealtimeSnapshot(payload.vehicles || [], payload.summary);
      }
    );

    socket.on(
      'real:gps:update',
      (payload: {
        vehicle: RegisteredVehicleRecord;
        summary?: Partial<HardwareFleetSummary>;
      }) => {
        if (payload?.vehicle) {
          useHardwareStore
            .getState()
            .applyRealtimeVehicleUpdate(payload.vehicle, payload.summary);
        }
      }
    );

    socket.on(
      'real:hardware:status',
      (payload: { summary?: Partial<HardwareFleetSummary> }) => {
        if (payload?.summary) {
          useHardwareStore.getState().applyOverviewCounts(payload.summary);
        }
        void useHardwareStore.getState().refreshAll();
      }
    );

    return () => {
      clearInterval(weatherTimer);
      socket.disconnect();
    };
  },
}));

/**
 * Strictly separates Demo fleet vs Real Hardware registered fleet.
 * Never mixes simulated buses with physical vehicles.
 */
export function useActiveFleetBuses(): Bus[] {
  const { buses, routes } = useBusStore();
  const { systemMode, vehicles } = useHardwareStore();
  return useMemo(() => {
    if (systemMode === 'real_hardware') {
      return projectRealVehiclesToMapBuses(vehicles, routes);
    }
    return buses;
  }, [systemMode, vehicles, routes, buses]);
}

export function useFilteredBuses(): Bus[] {
  const { searchQuery, filterStatus } = useBusStore();
  const activeFleet = useActiveFleetBuses();
  return useMemo(
    () =>
      activeFleet.filter((bus) => {
        if (filterStatus !== 'all' && bus.status !== filterStatus) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          return (
            bus.numberPlate.toLowerCase().includes(q) ||
            (bus.vehicleCode || '').toLowerCase().includes(q) ||
            bus.driverName.toLowerCase().includes(q) ||
            bus.routeName.toLowerCase().includes(q) ||
            bus.startTown.toLowerCase().includes(q) ||
            bus.endTown.toLowerCase().includes(q) ||
            bus.currentTown.toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [activeFleet, searchQuery, filterStatus]
  );
}
