export type SystemOperatingMode = 'demo' | 'real_hardware';

export type GpsConnectionStatus =
  | 'connected'
  | 'offline'
  | 'signal_weak'
  | 'no_gps_fix';

export type GpsMovementStatus =
  | 'moving'
  | 'idle'
  | 'stopped'
  | 'offline'
  | 'no_fix';

export type GpsNetworkType = 'wifi' | 'cellular_sim' | 'dual_wifi_4g';

export type GpsProtocolAdapterId =
  | 'wifi_http_json'
  | 'wifi_udp'
  | 'http_webhook'
  | 'mqtt_json'
  | 'tcp_nmea_json'
  | 'teltonika_codec8'
  | 'concox_gt06'
  | 'jtt808'
  | 'vendor_api';

export type MdvrConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'reconnecting';

export type MdvrProtocolType =
  | 'rtsp'
  | 'rtsps'
  | 'onvif'
  | 'webrtc_whep'
  | 'hls'
  | 'jt1078_gateway'
  | 'vendor_cloud_api';

export type CctvChannelStatus = 'live' | 'offline' | 'connecting' | 'error';

export type CctvQualityProfile = 'main' | 'sub';

export interface CctvChannelConfig {
  id: string;
  mdvrId: string;
  channelNumber: 1 | 2 | 3 | 4;
  label: string;
  enabled: boolean;
  streamPath: string;
  subStreamPath: string;
  preferredQuality: CctvQualityProfile;
  status: CctvChannelStatus;
  lastFrameAt: number | null;
  lastError: string | null;
}

export interface GpsDeviceRecord {
  id: string;
  imei: string;
  manufacturer: string;
  model: string;
  protocol: GpsProtocolAdapterId;
  networkType?: GpsNetworkType;
  wifiSsid?: string;
  localIp?: string;
  wifiRssiDbm?: number | null;
  simNumber: string;
  authKeyLast4: string;
  signalQuality: 'excellent' | 'good' | 'fair' | 'weak' | 'none';
  satellites: number;
  accuracyMeters: number | null;
  connectionStatus: GpsConnectionStatus;
  assignedVehicleId: string | null;
  lastSeenAt: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MdvrDeviceRecord {
  id: string;
  mdvrDeviceId: string;
  manufacturer: string;
  model: string;
  protocol: MdvrProtocolType;
  privateHost: string;
  rtspPort: number;
  apiBaseUrl: string;
  hasCredentials: boolean;
  totalChannels: number;
  firmwareVersion: string;
  connectionStatus: MdvrConnectionStatus;
  assignedVehicleId: string | null;
  channels: CctvChannelConfig[];
  lastHeartbeatAt: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LatestVehiclePosition {
  vehicleId: string;
  gpsDeviceId: string;
  imei: string;
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  gpsTimestamp: number;
  serverTimestamp: number;
  signalQuality: 'excellent' | 'good' | 'fair' | 'weak' | 'none';
  satellites: number;
  accuracyMeters: number | null;
  ignitionStatus: boolean;
  movementStatus: GpsMovementStatus;
  fixValid: boolean;
  isStaleLastKnown: boolean;
  protocol: GpsProtocolAdapterId;
  wifiRssiDbm?: number | null;
  wifiSsid?: string;
  localIp?: string;
  batteryVoltage?: number;
  odometerKm?: number;
}

export interface RegisteredVehicleRecord {
  id: string;
  vehicleCode: string; // e.g. BUS-001
  registrationNumber: string; // e.g. WP ND-3302
  model: string;
  routeId: string;
  routeName: string;
  routeNumber: string;
  gpsDeviceId: string | null;
  mdvrDeviceId: string | null;
  cameraCount: number;
  hardwareStatus: 'online' | 'partial' | 'offline' | 'unassigned';
  latestPosition: LatestVehiclePosition | null;
  gpsDevice?: GpsDeviceRecord | null;
  mdvrDevice?: MdvrDeviceRecord | null;
  createdAt: number;
  updatedAt: number;
}

export interface DeviceAssignmentRecord {
  id: string;
  vehicleId: string;
  vehicleCode: string;
  deviceType: 'gps' | 'mdvr';
  deviceRecordId: string;
  deviceIdentifier: string;
  assignedBy: string;
  assignedAt: number;
  unassignedAt: number | null;
  replaceReason?: string;
}

export interface ConnectionEventRecord {
  id: string;
  entityType: 'gps' | 'mdvr' | 'cctv' | 'system';
  entityId: string;
  vehicleId: string | null;
  eventType:
    | 'CONNECTED'
    | 'DISCONNECTED'
    | 'SIGNAL_WEAK'
    | 'NO_GPS_FIX'
    | 'RECONNECTING'
    | 'CAMERA_ONLINE'
    | 'CAMERA_OFFLINE'
    | 'AUTH_REJECTED'
    | 'MODE_SWITCH'
    | 'DEVICE_ASSIGNED'
    | 'DEVICE_REPLACED';
  severity: 'info' | 'warning' | 'error';
  message: string;
  timestamp: number;
}

export interface DeviceHealthLogRecord {
  id: string;
  deviceType: 'gps' | 'mdvr' | 'cctv_channel' | 'adapter';
  deviceId: string;
  vehicleId: string | null;
  status: string;
  latencyMs: number | null;
  details: string;
  timestamp: number;
}

export interface CctvAccessLogRecord {
  id: string;
  userId: string;
  userEmail: string;
  userRole: string;
  vehicleId: string;
  registrationNumber: string;
  channelNumber: 1 | 2 | 3 | 4;
  action: 'VIEW_START' | 'VIEW_END' | 'TEST_PROBE' | 'ACCESS_DENIED';
  ipAddress: string;
  tokenJti: string | null;
  timestamp: number;
}

export interface AdapterHealthStatus {
  id: GpsProtocolAdapterId | 'media_gateway';
  name: string;
  transport: string;
  status: 'active' | 'unconfigured' | 'disconnected' | 'error';
  details: string;
  packetsProcessed: number;
  lastActivityAt: number | null;
}

export interface HardwareFleetSummary {
  mode: SystemOperatingMode;
  totalRegisteredBuses: number;
  onlineBuses: number;
  offlineBuses: number;
  activeGpsDevices: number;
  activeMdvrDevices: number;
  activeCctvStreams: number;
  hardwareErrors: number;
  lanIp?: string;
  wifiUdpPort?: number;
  adapters: AdapterHealthStatus[];
  timestamp: number;
}

export interface CctvStreamAuthorizationResponse {
  mode: SystemOperatingMode;
  authorized: boolean;
  vehicleId: string;
  channelNumber: 1 | 2 | 3 | 4;
  channelLabel: string;
  status: CctvChannelStatus;
  isDemoPreview: boolean;
  streamType: 'webrtc_whep' | 'hls' | 'demo_canvas' | 'unavailable';
  webrtcWhepProxyUrl?: string;
  hlsProxyUrl?: string;
  sessionId?: string;
  expiresAt?: number;
  reason?: string;
}
