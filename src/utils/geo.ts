import type { SriLankaProvince } from '../types/bustrack';

const EARTH_RADIUS_KM = 6371;

export const SRI_LANKA_CENTER: [number, number] = [7.8731, 80.7718];
export const SRI_LANKA_BOUNDS: [[number, number], [number, number]] = [
  [5.45, 79.0],
  [10.35, 82.45],
];

/**
 * Returns an ideal initial Sri Lanka overview [center, zoom] tuned to the viewport size
 * so the entire island fits cleanly on phones without clipping east/west/north edges,
 * while preserving the classic zoom-8 view on tablets, portrait monitors, and desktop.
 */
export function getInitialIslandView(
  viewportWidth?: number,
  viewportHeight?: number
): { center: [number, number]; zoom: number } {
  const w =
    viewportWidth ??
    (typeof window !== 'undefined' ? window.innerWidth : 1280);
  const h =
    viewportHeight ??
    (typeof window !== 'undefined' ? window.innerHeight : 800);

  if (w < 430) {
    return { center: [7.88, 80.68], zoom: 7.25 };
  }
  if (w < 640) {
    return { center: [7.88, 80.68], zoom: 7.5 };
  }
  if (w < 1024) {
    return {
      center: [7.85, 80.62],
      zoom: h < 900 ? 7.5 : 8,
    };
  }
  return { center: [7.76, 80.32], zoom: 8 };
}

export const SRI_LANKA_PROVINCES_DISTRICTS: Record<SriLankaProvince, string[]> = {
  Western: ['Colombo', 'Gampaha', 'Kalutara'],
  Central: ['Kandy', 'Matale', 'Nuwara Eliya'],
  Southern: ['Galle', 'Matara', 'Hambantota'],
  Northern: ['Jaffna', 'Kilinochchi', 'Mannar', 'Mullaitivu', 'Vavuniya'],
  Eastern: ['Trincomalee', 'Batticaloa', 'Ampara'],
  'North Western': ['Kurunegala', 'Puttalam'],
  'North Central': ['Anuradhapura', 'Polonnaruwa'],
  Uva: ['Badulla', 'Monaragala'],
  Sabaragamuwa: ['Ratnapura', 'Kegalle'],
};

export const ALL_PROVINCES = Object.keys(
  SRI_LANKA_PROVINCES_DISTRICTS
) as SriLankaProvince[];

/**
 * Validates Sri Lankan vehicle number plates:
 * Examples: "NB-4521", "ND-5678", "WP ND-3302", "CP NC-8814", "NP ABC-1234"
 */
export function validateSriLankaPlate(plate: string): boolean {
  const cleaned = plate.trim().toUpperCase();
  const regex = /^(([A-Z]{2}\s+)?[A-Z]{2,3}-\d{4}|\d{2,3}-\d{4})$/;
  return regex.test(cleaned);
}

export function formatSriLankaPlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/\s+/g, ' ');
}

const SRI_LANKA_TOWNS: {
  name: string;
  lat: number;
  lng: number;
  province: SriLankaProvince;
  district: string;
}[] = [
  { name: 'Pettah Central Bus Stand, Colombo', lat: 6.9344, lng: 79.8528, province: 'Western', district: 'Colombo' },
  { name: 'Kottawa Makumbura Hub (E01)', lat: 6.8412, lng: 79.9654, province: 'Western', district: 'Colombo' },
  { name: 'Kadawatha Interchange (A1)', lat: 7.0015, lng: 79.9512, province: 'Western', district: 'Gampaha' },
  { name: 'Nittambuwa Town (A1)', lat: 7.1442, lng: 80.0956, province: 'Western', district: 'Gampaha' },
  { name: 'Negombo Bus Terminal (A3)', lat: 7.2083, lng: 79.8358, province: 'Western', district: 'Gampaha' },
  { name: 'Kalutara Town (A2)', lat: 6.5854, lng: 79.9607, province: 'Western', district: 'Kalutara' },
  { name: 'Gelanigama Interchange (E01)', lat: 6.7155, lng: 79.9952, province: 'Western', district: 'Kalutara' },
  { name: 'Warakapola Town (A1)', lat: 7.2261, lng: 80.1965, province: 'Sabaragamuwa', district: 'Kegalle' },
  { name: 'Kegalle Town Clock Tower (A1)', lat: 7.2513, lng: 80.3464, province: 'Sabaragamuwa', district: 'Kegalle' },
  { name: 'Mawanella Town (A1)', lat: 7.2535, lng: 80.4465, province: 'Sabaragamuwa', district: 'Kegalle' },
  { name: 'Kadugannawa Pass (A1)', lat: 7.2548, lng: 80.5218, province: 'Central', district: 'Kandy' },
  { name: 'Peradeniya Junction, Kandy', lat: 7.2692, lng: 80.5938, province: 'Central', district: 'Kandy' },
  { name: 'Kandy Goods Shed Bus Stand', lat: 7.2906, lng: 80.6337, province: 'Central', district: 'Kandy' },
  { name: 'Gampola Town (A5)', lat: 7.1644, lng: 80.5766, province: 'Central', district: 'Kandy' },
  { name: 'Ramboda Pass (A5)', lat: 7.0568, lng: 80.6955, province: 'Central', district: 'Nuwara Eliya' },
  { name: 'Nuwara Eliya Central Stand', lat: 6.9708, lng: 80.7672, province: 'Central', district: 'Nuwara Eliya' },
  { name: 'Dambulla Town Junction (A9)', lat: 7.8742, lng: 80.6511, province: 'Central', district: 'Matale' },
  { name: 'Habarana Town (A6)', lat: 8.0362, lng: 80.7518, province: 'North Central', district: 'Anuradhapura' },
  { name: 'Anuradhapura New Bus Stand (A9)', lat: 8.3114, lng: 80.4037, province: 'North Central', district: 'Anuradhapura' },
  { name: 'Vavuniya Bus Terminal (A9)', lat: 8.7542, lng: 80.4982, province: 'Northern', district: 'Vavuniya' },
  { name: 'Kilinochchi Town (A9)', lat: 9.3803, lng: 80.377, province: 'Northern', district: 'Kilinochchi' },
  { name: 'Jaffna Central Bus Stand', lat: 9.6615, lng: 80.0255, province: 'Northern', district: 'Jaffna' },
  { name: 'Kurunegala Bus Stand (A6)', lat: 7.4863, lng: 80.3647, province: 'North Western', district: 'Kurunegala' },
  { name: 'Chilaw Town (A3)', lat: 7.5758, lng: 79.7953, province: 'North Western', district: 'Puttalam' },
  { name: 'Puttalam Lagoon Stand (A3)', lat: 8.0362, lng: 79.8283, province: 'North Western', district: 'Puttalam' },
  { name: 'Kurundugahahetekma (E01)', lat: 6.2355, lng: 80.1512, province: 'Southern', district: 'Galle' },
  { name: 'Pinnaduwa Galle Interchange (E01)', lat: 6.0645, lng: 80.2468, province: 'Southern', district: 'Galle' },
  { name: 'Galle Central Bus Stand', lat: 6.0328, lng: 80.2168, province: 'Southern', district: 'Galle' },
  { name: 'Matara Bus Terminal (E01/A2)', lat: 5.9485, lng: 80.5469, province: 'Southern', district: 'Matara' },
  { name: 'Badulla Central Stand (A5)', lat: 6.9934, lng: 81.055, province: 'Uva', district: 'Badulla' },
  { name: 'Trincomalee Bus Stand (A6)', lat: 8.5711, lng: 81.2335, province: 'Eastern', district: 'Trincomalee' },
];

export function resolveNearestSriLankaTown(
  lat: number,
  lng: number
): { name: string; province: SriLankaProvince; district: string } {
  let closest = SRI_LANKA_TOWNS[0];
  let minDistance = Infinity;
  for (const town of SRI_LANKA_TOWNS) {
    const d = calculateDistanceKm(lat, lng, town.lat, town.lng);
    if (d < minDistance) {
      minDistance = d;
      closest = town;
    }
  }
  return {
    name: closest.name,
    province: closest.province,
    district: closest.district,
  };
}

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateBearing(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (Math.abs(lat1 - lat2) < 1e-7 && Math.abs(lng1 - lng2) < 1e-7) {
    return 0;
  }
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const deltaLambda = toRad(lng2 - lng1);

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

export function lerp(start: number, end: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return start + (end - start) * clamped;
}

export function lerpAngle(startDeg: number, endDeg: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const diff = ((((endDeg - startDeg) % 360) + 540) % 360) - 180;
  return (startDeg + diff * clamped + 360) % 360;
}

// Precomputed polyline cumulative distance cache for O(log N) 60fps road-snapping
const polylineCache = new WeakMap<
  [number, number][],
  { cumDist: number[]; totalDist: number }
>();

export function getPolylineMetrics(path: [number, number][]) {
  const cached = polylineCache.get(path);
  if (cached) return cached;

  const cumDist: number[] = [0];
  let totalDist = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const d = calculateDistanceKm(
      path[i][0],
      path[i][1],
      path[i + 1][0],
      path[i + 1][1]
    );
    totalDist += d;
    cumDist.push(totalDist);
  }
  const metrics = { cumDist, totalDist };
  polylineCache.set(path, metrics);
  return metrics;
}

/**
 * Interpolates exact coordinates and smooth road-tangent bearing along an ordered road polyline.
 * Uses binary search over cached cumulative distances for 60fps performance and a small road look-ahead
 * to turn smoothly around curves and intersections.
 */
export function interpolateAlongPolyline(
  path: [number, number][],
  progress: number,
  direction: 1 | -1 = 1
): { lat: number; lng: number; heading: number; segmentIndex: number } {
  if (!path || path.length === 0) {
    return { lat: 7.8731, lng: 80.7718, heading: 0, segmentIndex: 0 };
  }
  if (path.length === 1) {
    return { lat: path[0][0], lng: path[0][1], heading: 0, segmentIndex: 0 };
  }

  const p = Math.max(0, Math.min(1, progress));
  const { cumDist, totalDist } = getPolylineMetrics(path);

  if (totalDist === 0) {
    return { lat: path[0][0], lng: path[0][1], heading: 0, segmentIndex: 0 };
  }

  const targetDist = p * totalDist;

  // Binary search for segment i where cumDist[i] <= targetDist <= cumDist[i+1]
  let low = 0;
  let high = path.length - 2;
  let idx = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cumDist[mid] <= targetDist) {
      idx = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const segStart = cumDist[idx];
  const segEnd = cumDist[idx + 1];
  const segLen = segEnd - segStart;
  const localT = segLen > 0 ? (targetDist - segStart) / segLen : 0;

  const [lat1, lng1] = path[idx];
  const [lat2, lng2] = path[idx + 1];

  const lat = lerp(lat1, lat2, localT);
  const lng = lerp(lng1, lng2, localT);

  // Sample heading smoothly between a short distance behind and ahead on the road polyline
  const deltaLookP = Math.min(0.012, 0.14 / Math.max(10, totalDist));
  const pBack = Math.max(0, p - deltaLookP);
  const pFwd = Math.min(1, p + deltaLookP);

  const samplePosAt = (sp: number): [number, number] => {
    const sd = sp * totalDist;
    let lo = 0;
    let hi = path.length - 2;
    let si = 0;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (cumDist[m] <= sd) {
        si = m;
        lo = m + 1;
      } else {
        hi = m - 1;
      }
    }
    const d0 = cumDist[si];
    const d1 = cumDist[si + 1];
    const lt = d1 > d0 ? (sd - d0) / (d1 - d0) : 0;
    return [lerp(path[si][0], path[si + 1][0], lt), lerp(path[si][1], path[si + 1][1], lt)];
  };

  const [bLat, bLng] = samplePosAt(pBack);
  const [fLat, fLng] = samplePosAt(pFwd);

  const heading =
    direction === 1
      ? calculateBearing(bLat, bLng, fLat, fLng)
      : calculateBearing(fLat, fLng, bLat, bLng);

  return { lat, lng, heading, segmentIndex: idx };
}

/**
 * Computes maximum upcoming road bend angle (in degrees, 0..180) ahead of the bus
 * so the vehicle physics controller naturally decelerates before curves and intersections.
 */
export function getPolylineCurvatureDeg(
  path: [number, number][],
  progress: number,
  direction: 1 | -1 = 1
): number {
  if (!path || path.length < 4) return 0;
  const { totalDist } = getPolylineMetrics(path);
  if (totalDist <= 1) return 0;

  const stepP = Math.min(0.025, 0.35 / totalDist);
  const p0 = Math.max(0, Math.min(1, progress));
  const p1 = Math.max(0, Math.min(1, p0 + stepP * direction));
  const p2 = Math.max(0, Math.min(1, p0 + stepP * 2.2 * direction));

  const s0 = interpolateAlongPolyline(path, p0, direction);
  const s1 = interpolateAlongPolyline(path, p1, direction);
  const s2 = interpolateAlongPolyline(path, p2, direction);

  const d1 = Math.abs((((s1.heading - s0.heading) % 360) + 540) % 360 - 180);
  const d2 = Math.abs((((s2.heading - s1.heading) % 360) + 540) % 360 - 180);
  return Math.max(d1, d2);
}

/**
 * Map-matching / Road-Snapping for Mode B (Live GPS Tracking Mode):
 * Orthogonally projects a raw (lat, lng) GPS point onto the nearest road segment in `path`
 * so the 3D bus stays locked cleanly onto actual road geometry rather than cutting through buildings.
 */
export function snapLatLngToPolyline(
  lat: number,
  lng: number,
  path: [number, number][],
  direction: 1 | -1 = 1,
  hintProgress?: number
): {
  progress: number;
  lat: number;
  lng: number;
  heading: number;
  distanceOffRoadMeters: number;
  segmentIndex: number;
} {
  if (!path || path.length < 2) {
    return {
      progress: 0,
      lat,
      lng,
      heading: 0,
      distanceOffRoadMeters: 0,
      segmentIndex: 0,
    };
  }

  const { cumDist, totalDist } = getPolylineMetrics(path);
  const cosLat = Math.cos(toRad(lat));
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.max(0.1, cosLat);

  let bestScore = Infinity;
  let bestDistKm = Infinity;
  let bestProgress = 0;
  let bestIdx = 0;

  for (let i = 0; i < path.length - 1; i++) {
    const [aLat, aLng] = path[i];
    const [bLat, bLng] = path[i + 1];

    const ax = aLng * kmPerDegLng;
    const ay = aLat * kmPerDegLat;
    const bx = bLng * kmPerDegLng;
    const by = bLat * kmPerDegLat;
    const px = lng * kmPerDegLng;
    const py = lat * kmPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;

    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const distKm = Math.hypot(px - projX, py - projY);

    const segLength = cumDist[i + 1] - cumDist[i];
    const candProg = totalDist > 0 ? (cumDist[i] + t * segLength) / totalDist : 0;

    // Slight preference for progress continuity near the current road segment at intersections
    const continuityPenalty =
      hintProgress !== undefined ? Math.abs(candProg - hintProgress) * 1.2 : 0;
    const score = distKm + continuityPenalty;

    if (score < bestScore) {
      bestScore = score;
      bestDistKm = distKm;
      bestProgress = candProg;
      bestIdx = i;
    }
  }

  const snapped = interpolateAlongPolyline(path, bestProgress, direction);
  return {
    progress: bestProgress,
    lat: snapped.lat,
    lng: snapped.lng,
    heading: snapped.heading,
    distanceOffRoadMeters: Math.round(bestDistKm * 1000),
    segmentIndex: bestIdx,
  };
}

export function formatEtaFromMinutes(etaMinutes: number): string {
  const etaMs = Date.now() + Math.max(0, etaMinutes) * 60 * 1000;
  return formatColomboTime(etaMs);
}

/**
 * Slices the portion of the road polyline between progress `from` and `to`
 * so we can render traversed vs upcoming route sections just like Google Maps.
 */
export function slicePolylineBetweenProgress(
  path: [number, number][],
  startProgress: number,
  endProgress: number
): [number, number][] {
  if (!path || path.length < 2) return path;
  const p1 = Math.max(0, Math.min(1, Math.min(startProgress, endProgress)));
  const p2 = Math.max(0, Math.min(1, Math.max(startProgress, endProgress)));
  const startPt = interpolateAlongPolyline(path, p1, 1);
  const endPt = interpolateAlongPolyline(path, p2, 1);

  const result: [number, number][] = [[startPt.lat, startPt.lng]];
  for (let i = startPt.segmentIndex + 1; i <= endPt.segmentIndex; i++) {
    result.push(path[i]);
  }
  result.push([endPt.lat, endPt.lng]);
  return result;
}

export function formatColomboTime(
  timestamp: number | string | Date
): string {
  try {
    const d = new Date(timestamp);
    return d.toLocaleTimeString('en-LK', {
      timeZone: 'Asia/Colombo',
      hour12: true,
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(1, Math.round((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return `Updated ${diffSec} sec ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Updated ${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return `Updated ${hrs}h ${mins % 60}m ago`;
}

export function exportToCsv(
  filename: string,
  rows: Record<string, string | number | boolean | null | undefined>[]
): void {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const csvContent = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = row[h] ?? '';
          const escaped = String(val).replace(/"/g, '""');
          return `"${escaped}"`;
        })
        .join(',')
    ),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
