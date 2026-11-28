export type UserRole = 'fleet_admin' | 'fleet_viewer';

export type LanguageCode = 'en' | 'si' | 'ta';

export type BusStatus =
  | 'moving'
  | 'idle'
  | 'overspeeding'
  | 'parked'
  | 'offline';

export type MapLayerStyle =
  | 'google_light'
  | 'google_dark'
  | 'google_earth'
  | 'google_satellite';

export interface MapOverlaySettings {
  showGeofences: boolean;
  showSpeedCorridors: boolean;
  showWeatherRadar: boolean;
  showAllFleetAtLowZoom: boolean;
  streetViewPegmanMode: boolean;
}

export interface StreetViewTarget {
  lat: number;
  lng: number;
  heading: number;
  title: string;
  subtitle?: string;
  busId?: string;
  speedKmh?: number;
  routeLabel?: string;
  startLat?: number;
  startLng?: number;
  endLat?: number;
  endLng?: number;
}

export type VehicleTrackingMode = 'simulation' | 'live_gps';

export type MainMenuTab = 'map' | 'fleet' | 'hardware' | 'analytics' | 'manage';

export type SriLankaProvince =
  | 'Western'
  | 'Central'
  | 'Southern'
  | 'Northern'
  | 'Eastern'
  | 'North Western'
  | 'North Central'
  | 'Uva'
  | 'Sabaragamuwa';

export type ServiceStatus = 'ok' | 'due_soon' | 'overdue';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarInitials: string;
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  licenseNumber: string;
  assignedBusId: string | null;
  safetyScore: number; // 0 - 100
  overspeedCountWeek: number;
  harshBrakingCountWeek: number;
  harshCorneringCountWeek: number;
  excessiveIdleMinsWeek: number;
  hillCountryRoute: string;
}

export interface Route {
  id: string;
  routeNumber: string;
  name: string;
  startTown: string;
  endTown: string;
  province: SriLankaProvince;
  color: string;
  distanceKm: number;
  avgKmPerLiter: number;
  path: [number, number][]; // Exact OSRM road-snapped [lat, lng] coordinates
}

export interface Geofence {
  id: string;
  name: string;
  type: 'depot' | 'town' | 'hazard';
  lat: number;
  lng: number;
  radiusMeters: number;
  province: SriLankaProvince;
  district: string;
  speedAdvisoryKmh?: number;
}

export interface Bus {
  id: string;
  numberPlate: string; // e.g., "WP ND-3302", "NB-4521"
  model: string;
  driverId: string | null;
  driverName: string;
  driverPhone: string;
  imei: string;
  routeId: string;
  routeName: string;
  routeNumber: string;
  startTown: string;
  endTown: string;
  province: SriLankaProvince;
  district: string;
  currentTown: string;
  status: BusStatus;
  lat: number;
  lng: number;
  prevLat: number;
  prevLng: number;
  speedKmh: number;
  maxSpeedTodayKmh: number;
  speedLimitKmh: number;
  heading: number;
  engineOn: boolean;
  distanceTodayKm: number;
  lastUpdated: number;
  progressAlongRoute: number;
  prevProgressAlongRoute: number;
  direction: 1 | -1;

  // Dynamic Starting Point -> Destination Navigation & Dual-Mode Tracking
  trackingMode?: VehicleTrackingMode;
  dataSource?: 'demo' | 'real_hardware';
  vehicleCode?: string;
  mdvrDeviceId?: string | null;
  isStaleLastKnown?: boolean;
  gpsTimestamp?: number;
  accuracyMeters?: number | null;
  signalQuality?: string;
  totalRouteKm?: number;
  remainingDistanceKm?: number;
  etaMinutes?: number;
  estimatedArrivalTime?: string;
  isStoppedAtStation?: boolean;

  // 1. CAN-Bus & Ultrasonic Fuel Sensor Telemetry
  fuelLevelLiters: number;
  fuelTankCapacityLiters: number;
  fuelLevelPct: number;
  kmPerLiter: number;
  engineRpm: number;
  coolantTempC: number;
  fuelTheftDetected?: boolean;
  fuelDropLiters?: number;

  // 2. Automated Driver Behavior Scorecard (0 - 100)
  driverSafetyScore: number;
  overspeedCountWeek: number;
  harshBrakingCountWeek: number; // e.g., A1 Kadugannawa / A5 Nuwara Eliya
  excessiveIdleMinsWeek: number;

  // 3. Odometer-Based 10,000 km Service Interval Reminders
  odometerKm: number;
  lastServiceKm: number;
  nextServiceDueKm: number;
  serviceStatus: ServiceStatus;
  workshopLocation: string;

  // 4. Passenger Occupancy & Cabin Climate Telemetry
  seatCapacity?: number;
  passengerCount?: number;
  cabinTempC?: number;
  acOn?: boolean;

  // 5. Digital Twin Predictive Maintenance Health
  healthScore?: number;
  brakePadWearPct?: number; // % remaining pad life
  tireHealthPct?: number; // % remaining tread health
  batteryVoltage?: number; // 24V heavy-duty coach electrical bus
  oilLifePct?: number;
  predictedFailureRisk?: 'low' | 'moderate' | 'high';
  dtcCodes?: string[];
}

export interface LocationHistoryPoint {
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  progress: number;
  timestamp: string;
  town: string;
  event?: string;
  isOverspeed?: boolean;
  isStopPoint?: boolean;
}

export interface Trip {
  id: string;
  busId: string;
  numberPlate: string;
  model: string;
  routeId: string;
  routeName: string;
  driverName: string;
  date: string;
  startTime: string;
  endTime: string;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  pathHistory: LocationHistoryPoint[];
}

export type AlertType =
  | 'overspeed'
  | 'device_offline'
  | 'geofence_enter'
  | 'fuel_theft'
  | 'service_due'
  | 'harsh_braking';

export interface Alert {
  id: string;
  type: AlertType;
  severity: 'info' | 'warning' | 'critical';
  busId: string;
  numberPlate: string;
  title: string;
  message: string;
  town: string;
  timestamp: string;
  acknowledged: boolean;
  lat: number;
  lng: number;
}

export interface DispatchMessage {
  id: string;
  busId: string;
  numberPlate: string;
  driverName: string;
  priority: 'routine' | 'advisory' | 'urgent';
  message: string;
  timestamp: string;
  status: 'delivered' | 'acknowledged';
  sender: string;
}

export interface CityWeather {
  city: string;
  lat: number;
  lng: number;
  tempC: number;
  humidityPct: number;
  windKmh: number;
  rainMm: number;
  condition: 'clear' | 'partly_cloudy' | 'rain' | 'monsoon_storm' | 'hill_mist';
  advisory?: string;
}

export interface GPSIngestPayload {
  imei: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  ignition: boolean;
  fuelLevelLiters?: number;
  odometerKm?: number;
  timestamp?: string;
}
