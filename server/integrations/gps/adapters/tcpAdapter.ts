import net from 'node:net';
import type {
  AdapterHealthStatus,
  GpsProtocolAdapterId,
} from '../../../../src/types/hardware';
import type { RealTelemetryProcessor } from '../telemetryProcessor';
import type { IGpsTransportAdapter, NormalizedGpsTelemetry } from '../types';

export interface ITcpProtocolDecoder {
  readonly protocolId: GpsProtocolAdapterId;
  readonly label: string;
  canDecode(frame: Buffer): boolean;
  decode(frame: Buffer): NormalizedGpsTelemetry | { unsupportedReason: string } | null;
}

function nmeaCoordToDecimal(ddmm: string, hemi: string): number {
  const val = parseFloat(ddmm);
  if (!Number.isFinite(val)) return NaN;
  const deg = Math.floor(val / 100);
  const mins = val - deg * 100;
  let dec = deg + mins / 60;
  if (hemi === 'S' || hemi === 'W') dec = -dec;
  return Number(dec.toFixed(6));
}

function verifyNmeaChecksum(sentence: string): boolean {
  const starIdx = sentence.indexOf('*');
  if (starIdx === -1 || starIdx < 2 || sentence[0] !== '$') return false;
  const body = sentence.slice(1, starIdx);
  const expectedHex = sentence.slice(starIdx + 1, starIdx + 3).toUpperCase();
  let xor = 0;
  for (let i = 0; i < body.length; i++) xor ^= body.charCodeAt(i);
  return xor.toString(16).toUpperCase().padStart(2, '0') === expectedHex;
}

/**
 * Verified TCP Line Decoder supporting:
 * 1) Line-delimited JSON payloads
 * 2) Framed NMEA-0183 GPRMC/GNRMC packets: `$PRV,<imei>,<secret>,$GPRMC,...*CS`
 */
const JsonOrNmeaTcpDecoder: ITcpProtocolDecoder = {
  protocolId: 'tcp_nmea_json',
  label: 'TCP Line JSON / Framed NMEA-0183',
  canDecode(frame: Buffer) {
    const first = frame[0];
    return first === 0x7b /* '{' */ || first === 0x24 /* '$' */;
  },
  decode(frame: Buffer) {
    const line = frame.toString('utf8').trim();
    if (!line) return null;

    if (line.startsWith('{')) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        return {
          imei: String(obj.imei ?? ''),
          lat: Number(obj.lat),
          lng: Number(obj.lng),
          speedKmh: Number(obj.speedKmh ?? obj.speed ?? 0),
          heading: Number(obj.heading ?? 0),
          gpsTimestamp: Number(obj.gpsTimestamp ?? obj.timestamp ?? Date.now()),
          serverTimestamp: Date.now(),
          signalQuality: 'good',
          satellites: Number(obj.satellites ?? 8),
          accuracyMeters:
            typeof obj.accuracyMeters === 'number' ? obj.accuracyMeters : null,
          ignitionStatus: Boolean(obj.ignition ?? false),
          fixValid: obj.fixValid !== false,
          protocol: 'tcp_nmea_json',
          presentedSecret: String(obj.secret ?? ''),
        };
      } catch {
        return null;
      }
    }

    if (line.startsWith('$PRV,')) {
      const idxRmc = line.indexOf(',$G');
      if (idxRmc === -1) return null;
      const prefixParts = line.slice(0, idxRmc).split(',');
      const nmea = line.slice(idxRmc + 1);
      if (prefixParts.length < 3 || !verifyNmeaChecksum(nmea)) return null;
      const imei = prefixParts[1];
      const secret = prefixParts[2];
      const fields = nmea.split(',');
      if (fields.length < 9) return null;
      const statusValid = fields[2] === 'A';
      const lat = nmeaCoordToDecimal(fields[3], fields[4]);
      const lng = nmeaCoordToDecimal(fields[5], fields[6]);
      const knots = parseFloat(fields[7]) || 0;
      const course = parseFloat(fields[8]) || 0;
      return {
        imei,
        lat: statusValid ? lat : 0,
        lng: statusValid ? lng : 0,
        speedKmh: Math.round(knots * 1.852),
        heading: Math.round(course),
        gpsTimestamp: Date.now(),
        serverTimestamp: Date.now(),
        signalQuality: statusValid ? 'good' : 'none',
        satellites: statusValid ? 8 : 0,
        accuracyMeters: null,
        ignitionStatus: statusValid,
        fixValid: statusValid,
        protocol: 'tcp_nmea_json',
        presentedSecret: secret,
      };
    }

    return null;
  },
};

/**
 * Hardware-specific binary protocol plugin slots (do not fabricate/simulate packets).
 * When physical Teltonika FMB/FMC, Concox GT06, or JT/T 808 units are provisioned,
 * plug their exact AVL/protocol parser implementation into these registered slots.
 */
const VendorBinaryAdapterSlots: ITcpProtocolDecoder[] = [
  {
    protocolId: 'teltonika_codec8',
    label: 'Teltonika Codec 8/8E Binary Slot',
    canDecode: (buf) => buf.length >= 8 && buf.readUInt32BE(0) === 0,
    decode: () => ({
      unsupportedReason:
        'Teltonika Codec 8/8E binary frame received — activate verified Teltonika CRC-16 + AVL decoder once target device IMEI & firmware codec profile are confirmed.',
    }),
  },
  {
    protocolId: 'concox_gt06',
    label: 'Concox GT06 Binary Slot',
    canDecode: (buf) =>
      buf.length >= 5 &&
      ((buf[0] === 0x78 && buf[1] === 0x78) || (buf[0] === 0x79 && buf[1] === 0x79)),
    decode: () => ({
      unsupportedReason:
        'Concox GT06 binary frame received — activate verified GT06 CRC-ITU login/location ACK flow once hardware firmware table is confirmed.',
    }),
  },
  {
    protocolId: 'jtt808',
    label: 'JT/T 808 Terminal Binary Slot',
    canDecode: (buf) => buf.length >= 5 && buf[0] === 0x7e,
    decode: () => ({
      unsupportedReason:
        'JT/T 808 frame received — bind verified 0x7e escape/BCC terminal registration & 0x0200 location handler once MDVR/terminal version is selected.',
    }),
  },
];

export class TcpGpsGatewayAdapter implements IGpsTransportAdapter {
  public readonly id = 'tcp_nmea_json' as const;
  public readonly name = 'TCP/IP Socket Tracker Gateway';
  public readonly transport = 'TCP Socket Server + Pluggable Decoders';

  private server: net.Server | null = null;
  private status: AdapterHealthStatus['status'] = 'unconfigured';
  private details = 'Set GPS_TCP_PORT in .env (e.g. 5027) to open TCP listener.';
  private packetsProcessed = 0;
  private lastActivityAt: number | null = null;
  private decoders: ITcpProtocolDecoder[] = [
    JsonOrNmeaTcpDecoder,
    ...VendorBinaryAdapterSlots,
  ];
  private processor: RealTelemetryProcessor;

  constructor(processor: RealTelemetryProcessor) {
    this.processor = processor;
  }

  public start(): void {
    const port = Number(process.env.GPS_TCP_PORT || 0);
    if (!port) {
      this.status = 'unconfigured';
      this.details = 'GPS_TCP_PORT not set (set to open raw tracker TCP socket).';
      return;
    }

    this.server = net.createServer((socket) => {
      let buffer = '';
      socket.on('data', (chunk) => {
        this.lastActivityAt = Date.now();
        // Check binary protocol headers first
        if (chunk.length > 0 && chunk[0] !== 0x7b && chunk[0] !== 0x24) {
          for (const dec of this.decoders) {
            if (dec.canDecode(chunk)) {
              const out = dec.decode(chunk);
              if (out && 'unsupportedReason' in out) {
                socket.write(JSON.stringify({ ok: false, error: out.unsupportedReason }) + '\n');
              }
              return;
            }
          }
        }

        buffer += chunk.toString('utf8');
        if (buffer.length > 65536) {
          buffer = '';
          socket.destroy();
          return;
        }
        let nl = buffer.indexOf('\n');
        while (nl !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) {
            const decoded = JsonOrNmeaTcpDecoder.decode(Buffer.from(line, 'utf8'));
            if (decoded && !('unsupportedReason' in decoded)) {
              const res = this.processor.ingest(decoded, { requireSecret: true });
              if (res.accepted) this.packetsProcessed += 1;
              socket.write(JSON.stringify({ ok: res.accepted, reason: res.reason }) + '\n');
            } else {
              socket.write(JSON.stringify({ ok: false, error: 'Unrecognized frame' }) + '\n');
            }
          }
          nl = buffer.indexOf('\n');
        }
      });
    });

    this.server.on('error', (err) => {
      this.status = 'error';
      this.details = `TCP socket error on port ${port}: ${err.message}`;
    });

    this.server.listen(port, () => {
      this.status = 'active';
      this.details = `Listening on TCP port ${port} (JSON/NMEA + vendor binary slots)`;
    });
  }

  public stop(): void {
    this.server?.close();
    this.server = null;
    if (this.status === 'active') this.status = 'disconnected';
  }

  public getStatus(): AdapterHealthStatus {
    return {
      id: this.id,
      name: this.name,
      transport: this.transport,
      status: this.status,
      details: this.details,
      packetsProcessed: this.packetsProcessed,
      lastActivityAt: this.lastActivityAt,
    };
  }
}
