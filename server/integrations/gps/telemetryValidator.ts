import type { NormalizedGpsTelemetry } from './types';

export interface TelemetryValidationResult {
  valid: boolean;
  error?: string;
  normalized?: NormalizedGpsTelemetry;
}

export function normalizeGpsTimestamp(raw: unknown, fallbackMs: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Support seconds vs milliseconds cleanly
    return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const num = Number(raw);
    if (Number.isFinite(num)) {
      return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
    }
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackMs;
}

export function deriveSignalQuality(
  satellites: number,
  accuracyMeters: number | null,
  explicit?: string
): NormalizedGpsTelemetry['signalQuality'] {
  if (
    explicit === 'excellent' ||
    explicit === 'good' ||
    explicit === 'fair' ||
    explicit === 'weak' ||
    explicit === 'none'
  ) {
    return explicit;
  }
  if (satellites >= 10 && (accuracyMeters === null || accuracyMeters <= 8)) {
    return 'excellent';
  }
  if (satellites >= 6 && (accuracyMeters === null || accuracyMeters <= 20)) {
    return 'good';
  }
  if (satellites >= 4 || (accuracyMeters !== null && accuracyMeters <= 45)) {
    return 'fair';
  }
  if (satellites > 0 || (accuracyMeters !== null && accuracyMeters > 45)) {
    return 'weak';
  }
  return 'none';
}

export function validateNormalizedTelemetry(
  input: NormalizedGpsTelemetry
): TelemetryValidationResult {
  const serverTs = Date.now();
  const imei = String(input.imei || '').trim();
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(imei)) {
    return { valid: false, error: 'Invalid or missing device IMEI.' };
  }

  const fixValid = input.fixValid !== false;
  if (fixValid) {
    if (
      typeof input.lat !== 'number' ||
      typeof input.lng !== 'number' ||
      !Number.isFinite(input.lat) ||
      !Number.isFinite(input.lng)
    ) {
      return {
        valid: false,
        error: 'lat and lng must be finite numbers when fixValid is true.',
      };
    }
    if (input.lat < -90 || input.lat > 90 || input.lng < -180 || input.lng > 180) {
      return {
        valid: false,
        error: `Coordinates out of WGS84 range: (${input.lat}, ${input.lng}).`,
      };
    }
    if (input.lat === 0 && input.lng === 0) {
      return {
        valid: false,
        error: 'Null-Island (0, 0) coordinate rejected when fixValid=true.',
      };
    }
  }

  const speedKmh = Number(input.speedKmh ?? 0);
  if (!Number.isFinite(speedKmh) || speedKmh < 0 || speedKmh > 240) {
    return {
      valid: false,
      error: `Speed out of valid highway range (0..240 km/h): ${input.speedKmh}`,
    };
  }

  let heading = Number(input.heading ?? 0);
  if (!Number.isFinite(heading)) heading = 0;
  heading = ((heading % 360) + 360) % 360;

  const gpsTs = normalizeGpsTimestamp(input.gpsTimestamp, serverTs);
  // Reject packets claiming timestamps more than 10 minutes into the future
  if (gpsTs > serverTs + 10 * 60 * 1000) {
    return {
      valid: false,
      error: 'GPS timestamp exceeds allowed +10m clock skew.',
    };
  }

  const satellites = Math.max(0, Math.min(64, Math.round(Number(input.satellites ?? 8))));
  const accuracyMeters =
    typeof input.accuracyMeters === 'number' && Number.isFinite(input.accuracyMeters)
      ? Math.max(0, Number(input.accuracyMeters.toFixed(1)))
      : null;

  return {
    valid: true,
    normalized: {
      ...input,
      imei,
      speedKmh: Math.round(speedKmh),
      heading: Math.round(heading),
      gpsTimestamp: gpsTs,
      serverTimestamp: serverTs,
      satellites,
      accuracyMeters,
      signalQuality: deriveSignalQuality(
        satellites,
        accuracyMeters,
        input.signalQuality
      ),
      ignitionStatus: Boolean(input.ignitionStatus),
      fixValid,
    },
  };
}
