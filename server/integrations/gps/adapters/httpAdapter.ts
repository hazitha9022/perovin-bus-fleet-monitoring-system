import type { AdapterHealthStatus } from '../../../../src/types/hardware';
import type { RealTelemetryProcessor } from '../telemetryProcessor';
import type {
  GpsIngestResult,
  IGpsTransportAdapter,
  NormalizedGpsTelemetry,
} from '../types';

export interface RawHttpGpsPayload {
  imei?: string;
  deviceId?: string;
  mac?: string;
  lat?: number;
  latitude?: number;
  lng?: number;
  lon?: number;
  longitude?: number;
  speed?: number;
  speedKmh?: number;
  heading?: number;
  course?: number;
  angle?: number;
  ignition?: boolean | number;
  acc?: boolean | number;
  satellites?: number;
  sats?: number;
  accuracyMeters?: number;
  accuracy?: number;
  signalQuality?: string;
  rssi?: number;
  wifiRssi?: number;
  ssid?: string;
  wifiSsid?: string;
  ip?: string;
  localIp?: string;
  fixValid?: boolean;
  valid?: boolean;
  gpsTimestamp?: string | number;
  timestamp?: string | number;
  ts?: string | number;
  odometerKm?: number;
  batteryVoltage?: number;
  secret?: string;
  deviceSecret?: string;
}

function mapRssiQuality(
  rssi: number | null
): NormalizedGpsTelemetry['signalQuality'] {
  if (rssi === null || !Number.isFinite(rssi)) return 'good';
  if (rssi >= -60) return 'excellent';
  if (rssi >= -72) return 'good';
  if (rssi >= -83) return 'fair';
  return 'weak';
}

export class HttpGpsWebhookAdapter implements IGpsTransportAdapter {
  public readonly id = 'wifi_http_json' as const;
  public readonly name = 'Wi-Fi HTTP JSON / REST Webhook Adapter';
  public readonly transport = 'Wi-Fi / LAN HTTP POST /api/hardware/gps/ingest';

  private packetsProcessed = 0;
  private lastActivityAt: number | null = null;
  private lastError: string | null = null;
  private processor: RealTelemetryProcessor;

  constructor(processor: RealTelemetryProcessor) {
    this.processor = processor;
  }

  public start(): void {
    // Express route mounts directly onto /api/hardware/gps/ingest
  }

  public stop(): void {}

  public handlePayload(
    body: RawHttpGpsPayload,
    presentedSecret: string,
    rawBody?: string,
    hmacHeader?: string,
    clientIp?: string
  ): GpsIngestResult {
    const rssiVal =
      typeof (body.rssi ?? body.wifiRssi) === 'number'
        ? Number(body.rssi ?? body.wifiRssi)
        : null;
    const ssidVal = (body.ssid ?? body.wifiSsid)?.trim() || undefined;
    const isWifiPayload = Boolean(
      ssidVal || rssiVal !== null || body.ip || body.localIp || body.mac
    );

    const normalized: NormalizedGpsTelemetry = {
      imei: String(body.imei ?? body.deviceId ?? body.mac ?? '').trim(),
      lat: Number(body.lat ?? body.latitude),
      lng: Number(body.lng ?? body.lon ?? body.longitude),
      speedKmh: Number(body.speedKmh ?? body.speed ?? 0),
      heading: Number(body.heading ?? body.course ?? body.angle ?? 0),
      gpsTimestamp: Number(
        typeof (body.gpsTimestamp ?? body.timestamp ?? body.ts) === 'number'
          ? (body.gpsTimestamp ?? body.timestamp ?? body.ts)
          : Date.parse(String(body.gpsTimestamp ?? body.timestamp ?? body.ts ?? Date.now()))
      ),
      serverTimestamp: Date.now(),
      signalQuality:
        (body.signalQuality as NormalizedGpsTelemetry['signalQuality']) ||
        mapRssiQuality(rssiVal),
      satellites: Number(body.satellites ?? body.sats ?? 8),
      accuracyMeters:
        body.accuracyMeters !== undefined
          ? Number(body.accuracyMeters)
          : body.accuracy !== undefined
            ? Number(body.accuracy)
            : null,
      ignitionStatus: Boolean(body.ignition ?? body.acc ?? true),
      fixValid: body.fixValid ?? body.valid ?? true,
      protocol: isWifiPayload ? 'wifi_http_json' : 'http_webhook',
      wifiRssiDbm: rssiVal,
      wifiSsid: ssidVal,
      localIp:
        (body.localIp ?? body.ip)?.trim() ||
        clientIp?.replace(/^::ffff:/, '') ||
        undefined,
      odometerKm:
        typeof body.odometerKm === 'number' ? body.odometerKm : undefined,
      batteryVoltage:
        typeof body.batteryVoltage === 'number'
          ? body.batteryVoltage
          : undefined,
      presentedSecret:
        presentedSecret || body.secret || body.deviceSecret || '',
      rawBodyForHmac: rawBody,
      hmacSignatureHex: hmacHeader,
    };

    const result = this.processor.ingest(normalized, { requireSecret: true });
    this.lastActivityAt = Date.now();
    if (result.accepted) {
      this.packetsProcessed += 1;
      this.lastError = null;
    } else {
      this.lastError = result.reason || 'Rejected packet';
    }
    return result;
  }

  public getStatus(): AdapterHealthStatus {
    return {
      id: this.id,
      name: this.name,
      transport: this.transport,
      status: 'active',
      details:
        this.lastError ||
        'Authenticated JSON/Webhook ingestion active with IMEI + key verification',
      packetsProcessed: this.packetsProcessed,
      lastActivityAt: this.lastActivityAt,
    };
  }
}
