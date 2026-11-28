import express from 'express';
import { signToken, verifyToken, type AuthenticatedRequest } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { verifyPassword } from '../security/crypto';
import { hardwareRepo } from '../db/hardwareStore';
import { fleetSimulator } from '../simulator/gpsSimulator';
import { hardwareRouter } from './hardwareApi';
import type {
  CityWeather,
  DispatchMessage,
  GPSIngestPayload,
} from '../../src/types/bustrack';
import { SEED_WEATHER_CITIES } from '../../src/data/seedData';
import { validateSriLankaPlate } from '../../src/utils/geo';

export const apiRouter = express.Router();

let weatherCache: { expiresAt: number; cities: CityWeather[] } | null = null;
const dispatchAuditLog: DispatchMessage[] = [];

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'auth-login',
});

apiRouter.use('/hardware', hardwareRouter);

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    platform: 'PEROVIN IoT Fleet Engine',
    company: 'Lanka Ashok Leyland',
    mode: hardwareRepo.getMode(),
    demoBusesCount: fleetSimulator.buses.length,
    registeredRealBusesCount: hardwareRepo.listVehicles().length,
    timestamp: new Date().toISOString(),
  });
});

// Strict Credential Authentication (used in both modes, mandatory in REAL_HARDWARE mode)
apiRouter.post('/auth/login', authRateLimiter, (req, res) => {
  const { identifier, password } = req.body as {
    identifier?: string;
    password?: string;
  };

  if (!identifier?.trim() || !password) {
    res.status(400).json({
      error: 'Email/phone identifier and password are required.',
    });
    return;
  }

  const userRecord = hardwareRepo.findUserByIdentifier(identifier);
  if (!userRecord || !verifyPassword(password, userRecord.passwordHash)) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const { passwordHash: _pw, ...publicUser } = userRecord;
  const token = signToken(publicUser);
  res.json({
    token,
    user: publicUser,
    mode: hardwareRepo.getMode(),
  });
});

// Explicit Demo Quick-Access Endpoint (strictly disabled in REAL_HARDWARE mode)
apiRouter.post('/auth/demo-login', authRateLimiter, (req, res) => {
  if (hardwareRepo.getMode() === 'real_hardware') {
    res.status(403).json({
      error:
        'Demo quick-login is disabled while operating in REAL HARDWARE MODE. Sign in with verified corporate credentials.',
    });
    return;
  }

  const { userId } = req.body as { userId?: string };
  const matched =
    (userId ? hardwareRepo.findUserById(userId) : undefined) ||
    hardwareRepo.findUserByIdentifier('fleet@ashokleyland.lk');

  if (!matched) {
    res.status(404).json({ error: 'Demo user not found.' });
    return;
  }

  const { passwordHash: _pw, ...publicUser } = matched;
  const token = signToken(publicUser);
  res.json({
    token,
    user: publicUser,
    mode: hardwareRepo.getMode(),
  });
});

apiRouter.get('/auth/me', verifyToken, (req: AuthenticatedRequest, res) => {
  res.json({
    user: req.user,
    mode: hardwareRepo.getMode(),
  });
});

// Live Road Directions API via OSRM
apiRouter.get('/directions', verifyToken, async (req, res) => {
  const { fromLat, fromLng, toLat, toLng } = req.query;
  if (!fromLat || !fromLng || !toLat || !toLng) {
    res.status(400).json({ error: 'fromLat, fromLng, toLat, toLng are required' });
    return;
  }
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const r = await fetch(url);
    const json = (await r.json()) as {
      routes?: {
        distance: number;
        duration: number;
        geometry: { coordinates: [number, number][] };
      }[];
    };
    const route = json.routes?.[0];
    if (!route) {
      res.status(404).json({ error: 'No road route found' });
      return;
    }
    const path = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    res.json({
      distanceKm: Number((route.distance / 1000).toFixed(1)),
      durationMin: Math.round(route.duration / 60),
      path,
    });
  } catch {
    res.status(502).json({ error: 'Routing service unavailable' });
  }
});

// Legacy Demo GPS Simulator Endpoint (blocked in Real Hardware Mode; never falls back to wrong bus)
apiRouter.post('/gps/ingest', (req, res) => {
  if (hardwareRepo.getMode() === 'real_hardware') {
    res.status(403).json({
      error:
        'Legacy demo ingest is disabled in REAL HARDWARE MODE. Use authenticated /api/hardware/gps/ingest.',
    });
    return;
  }

  const payload = req.body as GPSIngestPayload;
  if (
    !payload ||
    !payload.imei ||
    typeof payload.lat !== 'number' ||
    typeof payload.lng !== 'number'
  ) {
    res.status(400).json({
      error:
        'Required JSON fields: imei, lat, lng, speed, heading, ignition, timestamp',
    });
    return;
  }

  const result = fleetSimulator.ingestTrackerPacket(payload);
  if (!result.bus) {
    res.status(404).json({
      error: `Demo IMEI "${payload.imei}" did not match any demo bus.`,
    });
    return;
  }

  res.json({
    status: 'ok',
    source: 'DEMO_SIMULATED',
    busNumberPlate: result.bus.numberPlate,
    currentTown: result.bus.currentTown,
    alert: result.alert,
  });
});

// Demo Snapshot Endpoint (explicitly guarded so it never leaks simulated fleet into Real Hardware mode)
apiRouter.get('/snapshot', (_req, res) => {
  const mode = hardwareRepo.getMode();
  if (mode === 'real_hardware') {
    res.json({
      mode,
      source: 'REAL_HARDWARE',
      buses: [],
      drivers: [],
      routes: fleetSimulator.routes,
      geofences: fleetSimulator.geofences,
      alerts: [],
      trips: [],
    });
    return;
  }

  res.json({
    mode,
    source: 'DEMO_SIMULATED',
    buses: fleetSimulator.buses,
    drivers: fleetSimulator.drivers,
    routes: fleetSimulator.routes,
    geofences: fleetSimulator.geofences,
    alerts: fleetSimulator.alerts,
    trips: fleetSimulator.trips,
  });
});

apiRouter.post('/validate-plate', (req, res) => {
  const { numberPlate } = req.body as { numberPlate?: string };
  res.json({ valid: Boolean(numberPlate && validateSriLankaPlate(numberPlate)) });
});

// Live Sri Lanka Multi-City Weather & Monsoon Hazard Endpoint (Open-Meteo + Resilient Fallback)
apiRouter.get('/weather/sri-lanka', async (_req, res) => {
  if (weatherCache && Date.now() < weatherCache.expiresAt) {
    res.json({ source: 'live_cached', cities: weatherCache.cities });
    return;
  }

  try {
    const lats = SEED_WEATHER_CITIES.map((c) => c.lat).join(',');
    const lngs = SEED_WEATHER_CITIES.map((c) => c.lng).join(',');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&timezone=Asia%2FColombo`;
    const r = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!r.ok) throw new Error('Open-Meteo non-200');
    const raw = (await r.json()) as Array<{
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
    }>;

    if (Array.isArray(raw) && raw.length === SEED_WEATHER_CITIES.length) {
      const cities: CityWeather[] = SEED_WEATHER_CITIES.map((base, idx) => {
        const cur = raw[idx]?.current;
        if (!cur) return base;
        const code = cur.weather_code ?? 1;
        const rainMm = Number((cur.precipitation ?? base.rainMm).toFixed(1));
        let condition: CityWeather['condition'] = 'partly_cloudy';
        if (code >= 95 || rainMm >= 8) condition = 'monsoon_storm';
        else if (code >= 51 || rainMm >= 1.2)
          condition = base.city === 'Nuwara Eliya' ? 'hill_mist' : 'rain';
        else if (code === 45 || code === 48) condition = 'hill_mist';
        else if (code <= 1) condition = 'clear';

        return {
          ...base,
          tempC: Math.round(cur.temperature_2m ?? base.tempC),
          humidityPct: Math.round(cur.relative_humidity_2m ?? base.humidityPct),
          windKmh: Math.round(cur.wind_speed_10m ?? base.windKmh),
          rainMm,
          condition,
        };
      });

      weatherCache = {
        expiresAt: Date.now() + 10 * 60 * 1000,
        cities,
      };
      res.json({ source: 'open_meteo_live', cities });
      return;
    }
  } catch {
    // Fallback cleanly to Sri Lanka meteorological baseline
  }

  res.json({ source: 'sri_lanka_baseline', cities: SEED_WEATHER_CITIES });
});

// Driver Dispatch Messaging & Control Room Audit Endpoint
apiRouter.post('/dispatch/send', (req, res) => {
  const body = req.body as Partial<DispatchMessage>;
  if (!body?.busId || !body?.message) {
    res.status(400).json({ error: 'busId and message are required.' });
    return;
  }
  const entry: DispatchMessage = {
    id: body.id || `dsp-${Date.now()}`,
    busId: body.busId,
    numberPlate: body.numberPlate || body.busId,
    driverName: body.driverName || 'Assigned Operator',
    priority: body.priority || 'routine',
    message: String(body.message).slice(0, 280),
    timestamp: body.timestamp || new Date().toISOString(),
    status: 'delivered',
    sender: body.sender || 'Fleet Control Room',
  };
  dispatchAuditLog.unshift(entry);
  if (dispatchAuditLog.length > 100) dispatchAuditLog.length = 100;
  res.json({ status: 'ok', dispatch: entry });
});

apiRouter.get('/dispatch/logs', (_req, res) => {
  res.json({ logs: dispatchAuditLog });
});

// Executive Analytics Summary Endpoint
apiRouter.get('/analytics/executive', (_req, res) => {
  const mode = hardwareRepo.getMode();
  const activeBuses = mode === 'real_hardware' ? [] : fleetSimulator.buses;
  const totalDistKm = activeBuses.reduce((s, b) => s + b.distanceTodayKm, 0);
  const avgKmPerL =
    activeBuses.reduce((s, b) => s + b.kmPerLiter, 0) /
    Math.max(1, activeBuses.length);
  const litersConsumedToday = totalDistKm / Math.max(2.5, avgKmPerL);
  const dieselPriceLkr = 286; // Sri Lanka CPC Auto Diesel LKR/L

  res.json({
    mode,
    fleetSize:
      mode === 'real_hardware'
        ? hardwareRepo.listVehicles().length
        : activeBuses.length,
    totalDistanceTodayKm: Math.round(totalDistKm),
    estimatedDieselLitersToday: Math.round(litersConsumedToday),
    estimatedFuelCostLkrToday: Math.round(litersConsumedToday * dieselPriceLkr),
    estimatedCo2KgToday: Math.round(litersConsumedToday * 2.68),
    timestamp: new Date().toISOString(),
  });
});
