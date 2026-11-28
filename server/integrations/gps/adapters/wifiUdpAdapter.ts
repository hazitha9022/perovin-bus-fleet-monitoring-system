import dgram from 'node:dgram';
import type { AdapterHealthStatus } from '../../../../src/types/hardware';
import type { RealTelemetryProcessor } from '../telemetryProcessor';
import type { IGpsTransportAdapter, NormalizedGpsTelemetry } from '../types';

function rssiToSignalQuality(
  rssi?: number | null
): NormalizedGpsTelemetry['signalQuality'] {
  if (typeof rssi !== 'number' || !Number.isFinite(rssi)) return 'good';
  if (rssi >= -60) return 'excellent';
  if (rssi >= -72) return 'good';
  if (rssi >= -83) return 'fair';
  return 'weak';
}

/**
 * Wi-Fi UDP Datagram GPS Adapter (Port 5028 default).
 * Designed for ESP32 / ESP8266 / Pico W + NEO-6M / NEO-M8N Wi-Fi GPS modules sending
 * lightweight JSON datagrams over coach Wi-Fi hotspot or depot Wi-Fi LAN.
 */
export class WifiUdpGpsAdapter implements IGpsTransportAdapter {
  public readonly id = 'wifi_udp' as const;
  public readonly name = 'Wi-Fi UDP GPS Module Listener';
  public readonly transport = 'Wi-Fi 802.11 UDP JSON Datagram';

  private socket: dgram.Socket | null = null;
  private status: AdapterHealthStatus['status'] = 'unconfigured';
  private details = 'Wi-Fi UDP socket initializing...';
  private packetsProcessed = 0;
  private lastActivityAt: number | null = null;
  private processor: RealTelemetryProcessor;
  public port = Number(process.env.GPS_WIFI_UDP_PORT || 5028);

  constructor(processor: RealTelemetryProcessor) {
    this.processor = processor;
  }

  public start(): void {
    if (process.env.GPS_WIFI_UDP_PORT === '0') {
      this.status = 'unconfigured';
      this.details = 'Disabled via GPS_WIFI_UDP_PORT=0.';
      return;
    }

    const sock = dgram.createSocket('udp4');
    this.socket = sock;

    sock.on('error', (err) => {
      this.status = 'unconfigured';
      this.details = `UDP port ${this.port} busy/skipped (${err.message}); Wi-Fi HTTP JSON active.`;
      try {
        sock.close();
      } catch {
        // ignore
      }
      this.socket = null;
    });

    sock.on('message', (msg, rinfo) => {
      this.handleDatagram(msg.toString('utf8'), rinfo.address);
    });

    sock.bind(this.port, () => {
      this.socket?.unref();
      this.status = 'active';
      this.details = `Listening on Wi-Fi UDP port ${this.port} for ESP32 / Wi-Fi GPS datagrams`;
    });
  }

  public handleDatagram(rawText: string, senderIp?: string): void {
    this.lastActivityAt = Date.now();
    const trimmed = rawText.trim();
    if (!trimmed.startsWith('{')) return;

    try {
      const body = JSON.parse(trimmed) as Record<string, unknown>;
      const rssiVal =
        typeof (body.rssi ?? body.wifiRssi) === 'number'
          ? Number(body.rssi ?? body.wifiRssi)
          : null;

      const normalized: NormalizedGpsTelemetry = {
        imei: String(body.imei ?? body.deviceId ?? body.mac ?? '').trim(),
        lat: Number(body.lat ?? body.latitude),
        lng: Number(body.lng ?? body.lon ?? body.longitude),
        speedKmh: Number(body.speedKmh ?? body.speed ?? 0),
        heading: Number(body.heading ?? body.course ?? 0),
        gpsTimestamp: Number(body.gpsTimestamp ?? body.timestamp ?? Date.now()),
        serverTimestamp: Date.now(),
        signalQuality:
          (body.signalQuality as NormalizedGpsTelemetry['signalQuality']) ||
          rssiToSignalQuality(rssiVal),
        satellites: Number(body.satellites ?? body.sats ?? 8),
        accuracyMeters:
          typeof (body.accuracyMeters ?? body.accuracy ?? body.hdop) === 'number'
            ? Number(body.accuracyMeters ?? body.accuracy ?? body.hdop)
            : null,
        ignitionStatus: Boolean(body.ignition ?? body.acc ?? true),
        fixValid: body.fixValid !== false && body.valid !== false,
        protocol: 'wifi_udp',
        wifiRssiDbm: rssiVal,
        wifiSsid: typeof body.ssid === 'string' ? body.ssid : undefined,
        localIp:
          typeof body.ip === 'string'
            ? body.ip
            : senderIp?.replace(/^::ffff:/, ''),
        presentedSecret: String(body.secret ?? body.deviceSecret ?? ''),
      };

      const res = this.processor.ingest(normalized, { requireSecret: true });
      if (res.accepted) {
        this.packetsProcessed += 1;
      }
    } catch {
      // ignore malformed UDP noise
    }
  }

  public stop(): void {
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
    if (this.status === 'active') this.status = 'disconnected';
  }

  public getStatus(): AdapterHealthStatus {
    return {
      id: this.id,
      name: this.name,
      transport: `${this.transport} (UDP :${this.port})`,
      status: this.status,
      details: this.details,
      packetsProcessed: this.packetsProcessed,
      lastActivityAt: this.lastActivityAt,
    };
  }
}
