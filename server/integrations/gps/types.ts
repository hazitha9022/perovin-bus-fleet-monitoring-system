import type {
  AdapterHealthStatus,
  GpsMovementStatus,
  GpsProtocolAdapterId,
  RegisteredVehicleRecord,
} from '../../../src/types/hardware';

export interface NormalizedGpsTelemetry {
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
  movementStatus?: GpsMovementStatus;
  fixValid: boolean;
  protocol: GpsProtocolAdapterId;
  wifiRssiDbm?: number | null;
  wifiSsid?: string;
  localIp?: string;
  odometerKm?: number;
  batteryVoltage?: number;
  presentedSecret?: string;
  rawBodyForHmac?: string;
  hmacSignatureHex?: string;
}

export interface GpsIngestResult {
  accepted: boolean;
  httpStatus: number;
  reason?: string;
  vehicle?: RegisteredVehicleRecord | null;
}

export interface IGpsTransportAdapter {
  readonly id: GpsProtocolAdapterId;
  readonly name: string;
  readonly transport: string;
  start(): void | Promise<void>;
  stop(): void | Promise<void>;
  getStatus(): AdapterHealthStatus;
}
