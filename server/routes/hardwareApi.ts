import os from 'node:os';
import express, { type Response } from 'express';
import { hardwareRepo } from '../db/hardwareStore';
import { gpsAdapterManager } from '../integrations/gps/adapters/adapterManager';
import type { RawHttpGpsPayload } from '../integrations/gps/adapters/httpAdapter';
import { realTelemetryProcessor } from '../integrations/gps/telemetryProcessor';
import { mediaGatewayService } from '../services/mediaGateway';
import {
  verifyToken,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  getFleetProvisionKey,
  verifyFleetProvisionKey,
} from '../security/crypto';
import { validateSriLankaPlate } from '../../src/utils/geo';
import type {
  CctvQualityProfile,
  GpsNetworkType,
  GpsProtocolAdapterId,
  MdvrProtocolType,
  SystemOperatingMode,
} from '../../src/types/hardware';

function detectLocalLanIp(): string {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        return addr.address;
      }
    }
  }
  return '127.0.0.1';
}

export const hardwareRouter = express.Router();

const ingestRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 1200,
  keyPrefix: 'gps-ingest',
  keyGenerator: (req) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (body && !Array.isArray(body)) {
      const id = String(body.imei ?? body.deviceId ?? body.mac ?? '').trim();
      if (id) return `dev:${id}`;
    }
    return (
      (req.headers['x-forwarded-for'] as string | undefined)
        ?.split(',')[0]
        ?.trim() ||
      req.socket.remoteAddress ||
      'unknown'
    );
  },
});

const provisionRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 240,
  keyPrefix: 'gps-provision',
});

const cctvRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: 'cctv-auth',
});

function sendMappedError(res: Response, err: unknown): void {
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  if (msg.startsWith('NOT_FOUND:')) {
    res.status(404).json({ error: msg.slice('NOT_FOUND:'.length) });
  } else if (msg.startsWith('CONFLICT:') || msg.startsWith('DUPLICATE:')) {
    res.status(409).json({
      error: msg.replace(/^(CONFLICT:|DUPLICATE:)/, ''),
    });
  } else if (msg.startsWith('VALIDATION:')) {
    res.status(400).json({ error: msg.slice('VALIDATION:'.length) });
  } else {
    res.status(500).json({ error: msg });
  }
}

function paramStr(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) || '';
}

function getClientIp(req: AuthenticatedRequest): string {
  return (
    (req.headers['x-forwarded-for'] as string | undefined)
      ?.split(',')[0]
      ?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

// ---- System Operating Mode (Demo vs. Real Hardware) ----
hardwareRouter.get('/mode', (_req, res) => {
  res.json({
    mode: hardwareRepo.getMode(),
    platform: 'PEROVIN IoT Fleet Engine',
    company: 'Lanka Ashok Leyland PLC',
    timestamp: Date.now(),
  });
});

hardwareRouter.post(
  '/mode',
  verifyToken,
  requireRole('fleet_admin'),
  (req: AuthenticatedRequest, res) => {
    const { mode } = req.body as { mode?: SystemOperatingMode };
    if (mode !== 'demo' && mode !== 'real_hardware') {
      res.status(400).json({ error: 'mode must be "demo" or "real_hardware".' });
      return;
    }
    const next = hardwareRepo.setMode(mode, req.user?.email || 'admin');
    realTelemetryProcessor.broadcastOverviewStatus();
    res.json({
      mode: next,
      overview: hardwareRepo.getOverviewCounts(),
    });
  }
);

// ---- Hardware Monitoring Overview & Logs ----
hardwareRouter.get('/overview', verifyToken, (_req, res) => {
  const summary = hardwareRepo.getOverviewCounts();
  res.json({
    mode: hardwareRepo.getMode(),
    ...summary,
    lanIp: detectLocalLanIp(),
    wifiUdpPort: gpsAdapterManager.wifiUdpAdapter.port,
    adapters: [
      ...gpsAdapterManager.getAllStatuses(),
      mediaGatewayService.getAdapterStatus(),
    ],
    timestamp: Date.now(),
  });
});

hardwareRouter.get('/events', verifyToken, (req, res) => {
  const vehicleId = req.query.vehicleId as string | undefined;
  const limit = Number(req.query.limit) || 100;
  res.json({
    events: hardwareRepo.listConnectionEvents(vehicleId, limit),
  });
});

hardwareRouter.get('/health-logs', verifyToken, (req, res) => {
  const limit = Number(req.query.limit) || 100;
  res.json({
    logs: hardwareRepo.listHealthLogs(limit),
  });
});

hardwareRouter.get(
  '/cctv/access-logs',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    const limit = Number(req.query.limit) || 100;
    res.json({
      logs: hardwareRepo.listCctvAccessLogs(limit),
    });
  }
);

// ---- Physical Bus / Vehicle Registration ----
hardwareRouter.get('/vehicles', verifyToken, (_req, res) => {
  res.json({
    mode: hardwareRepo.getMode(),
    vehicles: hardwareRepo.listVehicles(),
  });
});

hardwareRouter.get('/vehicles/:id', verifyToken, (req, res) => {
  const v = hardwareRepo.getVehicle(paramStr(req.params.id));
  if (!v) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  res.json({ vehicle: v });
});

hardwareRouter.get('/vehicles/:id/telemetry', verifyToken, (req, res) => {
  const v = hardwareRepo.getVehicle(paramStr(req.params.id));
  if (!v) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  const limit = Number(req.query.limit) || 100;
  res.json({
    vehicleId: v.id,
    latestPosition: v.latestPosition,
    history: hardwareRepo.getVehicleTelemetryHistory(v.id, limit),
  });
});

hardwareRouter.post(
  '/vehicles',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    try {
      const { vehicleCode, registrationNumber, model, routeId } = req.body as {
        vehicleCode?: string;
        registrationNumber?: string;
        model?: string;
        routeId?: string;
      };
      if (!vehicleCode?.trim() || !registrationNumber?.trim()) {
        res.status(400).json({
          error: 'vehicleCode (e.g. BUS-001) and registrationNumber are required.',
        });
        return;
      }
      if (!validateSriLankaPlate(registrationNumber)) {
        res.status(400).json({
          error:
            'Invalid registrationNumber format (e.g. WP ND-3302 or NB-4521).',
        });
        return;
      }
      const vehicle = hardwareRepo.registerVehicle({
        vehicleCode,
        registrationNumber,
        model: model || 'LAL Viking 54-Seater',
        routeId: routeId || 'route-01',
      });
      realTelemetryProcessor.broadcastOverviewStatus();
      res.status(201).json({ vehicle });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.put(
  '/vehicles/:id',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    try {
      const { registrationNumber, model, routeId } = req.body as {
        registrationNumber?: string;
        model?: string;
        routeId?: string;
      };
      if (registrationNumber && !validateSriLankaPlate(registrationNumber)) {
        res.status(400).json({ error: 'Invalid Sri Lankan registrationNumber.' });
        return;
      }
      const vehicle = hardwareRepo.updateVehicle(paramStr(req.params.id), {
        registrationNumber,
        model,
        routeId,
      });
      res.json({ vehicle });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.delete(
  '/vehicles/:id',
  verifyToken,
  requireRole('fleet_admin'),
  (req: AuthenticatedRequest, res) => {
    try {
      hardwareRepo.deleteVehicle(
        paramStr(req.params.id),
        req.user?.email || 'admin'
      );
      realTelemetryProcessor.broadcastOverviewStatus();
      res.json({ deleted: true });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

// ---- GPS Device Registration & Testing ----
hardwareRouter.get('/gps-devices', verifyToken, (_req, res) => {
  res.json({ gpsDevices: hardwareRepo.listGpsDevices() });
});

hardwareRouter.post(
  '/gps-devices',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    try {
      const {
        imei,
        manufacturer,
        model,
        protocol,
        networkType,
        wifiSsid,
        localIp,
        simNumber,
        customAuthSecret,
      } = req.body as {
        imei?: string;
        manufacturer?: string;
        model?: string;
        protocol?: GpsProtocolAdapterId;
        networkType?: GpsNetworkType;
        wifiSsid?: string;
        localIp?: string;
        simNumber?: string;
        customAuthSecret?: string;
      };
      if (!imei?.trim()) {
        res.status(400).json({ error: 'GPS Device ID / MAC / IMEI is required.' });
        return;
      }
      const created = hardwareRepo.registerGpsDevice({
        imei,
        manufacturer: manufacturer || 'ESP32 + NEO-6M',
        model: model || 'Wi-Fi GPS Module',
        protocol: protocol || 'wifi_http_json',
        networkType,
        wifiSsid,
        localIp,
        simNumber,
        customAuthSecret,
      });
      res.status(201).json(created);
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.post(
  '/gps-devices/:id/rotate-secret',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    try {
      const rotated = hardwareRepo.rotateGpsDeviceSecret(paramStr(req.params.id));
      res.json(rotated);
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.post(
  '/gps-devices/:id/test',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    const dev = hardwareRepo.getInternalGpsDeviceById(paramStr(req.params.id));
    if (!dev) {
      res.status(404).json({ error: 'GPS device not found.' });
      return;
    }
    const ageSec = dev.lastSeenAt
      ? Math.round((Date.now() - dev.lastSeenAt) / 1000)
      : null;
    const ok = dev.connectionStatus === 'connected' && ageSec !== null && ageSec < 120;
    const message = ok
      ? `GPS IMEI ${dev.imei} active (last packet ${ageSec}s ago via ${dev.protocol}).`
      : dev.lastSeenAt
        ? `GPS IMEI ${dev.imei} status is ${dev.connectionStatus.toUpperCase()} (last seen ${ageSec}s ago).`
        : `No physical GPS packets received yet from IMEI ${dev.imei}.`;

    hardwareRepo.recordHealthLog({
      deviceType: 'gps',
      deviceId: dev.imei,
      vehicleId: dev.assignedVehicleId,
      status: dev.connectionStatus,
      latencyMs: null,
      details: message,
    });

    res.json({
      reachable: ok,
      connectionStatus: dev.connectionStatus,
      lastSeenAt: dev.lastSeenAt,
      ageSeconds: ageSec,
      message,
    });
  }
);

// ---- Zero-Touch "Plug & Claim" Fleet Provisioning ----
hardwareRouter.get(
  '/provision-config',
  verifyToken,
  requireRole('fleet_admin'),
  (_req, res) => {
    res.json({
      provisionKey: getFleetProvisionKey(),
      lanIp: detectLocalLanIp(),
      provisionPath: '/api/hardware/gps/provision',
      ingestPath: '/api/hardware/gps/ingest',
      wifiUdpPort: gpsAdapterManager.wifiUdpAdapter.port,
      recommendedIntervalMs: 3000,
    });
  }
);

hardwareRouter.post('/gps/provision', provisionRateLimiter, (req, res) => {
  const body = (req.body || {}) as {
    deviceId?: string;
    imei?: string;
    manufacturer?: string;
    model?: string;
    protocol?: GpsProtocolAdapterId;
    ssid?: string;
    wifiSsid?: string;
    ip?: string;
    localIp?: string;
    rssi?: number;
    wifiRssi?: number;
    provisionKey?: string;
  };

  const presentedProvisionKey =
    (req.headers['x-provision-key'] as string | undefined)?.trim() ||
    body.provisionKey?.trim() ||
    '';

  if (!verifyFleetProvisionKey(presentedProvisionKey)) {
    res.status(401).json({
      provisioned: false,
      error: 'Invalid or missing X-Provision-Key.',
    });
    return;
  }

  const deviceId = String(body.deviceId ?? body.imei ?? '').trim();
  if (!deviceId) {
    res.status(400).json({
      provisioned: false,
      error: 'deviceId (or imei) is required.',
    });
    return;
  }

  const existingDeviceKey =
    (req.headers['x-device-key'] as string | undefined)?.trim() || '';
  const clientIp =
    (req.headers['x-forwarded-for'] as string | undefined)
      ?.split(',')[0]
      ?.trim() ||
    req.socket.remoteAddress?.replace(/^::ffff:/, '') ||
    undefined;

  try {
    const result = hardwareRepo.provisionOrRefreshGpsDevice({
      deviceId,
      manufacturer: body.manufacturer,
      model: body.model,
      protocol: body.protocol || 'wifi_http_json',
      wifiSsid: body.ssid ?? body.wifiSsid,
      localIp: (body.ip ?? body.localIp)?.trim() || clientIp,
      wifiRssiDbm:
        typeof (body.rssi ?? body.wifiRssi) === 'number'
          ? Number(body.rssi ?? body.wifiRssi)
          : null,
      existingDeviceKey,
    });
    realTelemetryProcessor.broadcastOverviewStatus();
    res.status(result.alreadyRegistered ? 200 : 201).json({
      provisioned: true,
      alreadyRegistered: result.alreadyRegistered,
      imei: result.device.imei,
      deviceKey: result.plainAuthSecret,
      assigned: Boolean(result.assignedVehicle),
      vehicleCode: result.assignedVehicle?.vehicleCode || null,
      registrationNumber: result.assignedVehicle?.registrationNumber || null,
      ingestPath: '/api/hardware/gps/ingest',
    });
  } catch (err) {
    sendMappedError(res, err);
  }
});

hardwareRouter.post(
  '/gps/claim',
  verifyToken,
  requireRole('fleet_admin'),
  (req: AuthenticatedRequest, res) => {
    try {
      const {
        gpsRecordId,
        vehicleId,
        vehicleCode,
        registrationNumber,
        model,
        routeId,
        replaceExisting,
      } = req.body as {
        gpsRecordId?: string;
        vehicleId?: string;
        vehicleCode?: string;
        registrationNumber?: string;
        model?: string;
        routeId?: string;
        replaceExisting?: boolean;
      };

      if (!gpsRecordId?.trim()) {
        res.status(400).json({ error: 'gpsRecordId is required.' });
        return;
      }

      const gps = hardwareRepo.getInternalGpsDeviceById(gpsRecordId.trim());
      if (!gps) {
        res.status(404).json({ error: 'GPS device not found.' });
        return;
      }
      if (gps.assignedVehicleId) {
        const owner = hardwareRepo.getVehicle(gps.assignedVehicleId);
        res.status(409).json({
          error: `GPS module ${gps.imei} is already bound to ${owner?.vehicleCode || gps.assignedVehicleId}.`,
        });
        return;
      }

      const actorEmail = req.user?.email || 'admin';
      let targetVehicleId = vehicleId?.trim() || '';

      if (!targetVehicleId) {
        if (!vehicleCode?.trim() || !registrationNumber?.trim()) {
          res.status(400).json({
            error:
              'Select an existing vehicleId or enter vehicleCode and registrationNumber.',
          });
          return;
        }
        if (!validateSriLankaPlate(registrationNumber)) {
          res.status(400).json({
            error:
              'Invalid registrationNumber format (e.g. WP ND-3302 or NB-4521).',
          });
          return;
        }
        const created = hardwareRepo.registerVehicle({
          vehicleCode,
          registrationNumber,
          model: model || 'LAL Viking 54-Seater',
          routeId: routeId || 'route-01',
        });
        targetVehicleId = created.id;
      }

      const vehicle = hardwareRepo.assignDeviceToVehicle(
        targetVehicleId,
        'gps',
        gps.id,
        actorEmail,
        Boolean(replaceExisting),
        replaceExisting ? 'Plug & Claim GPS swap' : undefined
      );

      realTelemetryProcessor.broadcastRealVehicleUpdate(vehicle);
      realTelemetryProcessor.broadcastOverviewStatus();
      res.json({ vehicle });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

// ---- MDVR Device & 4-Channel Config ----
hardwareRouter.get('/mdvr-devices', verifyToken, (_req, res) => {
  res.json({ mdvrDevices: hardwareRepo.listMdvrDevices() });
});

hardwareRouter.post(
  '/mdvr-devices',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    try {
      const {
        mdvrDeviceId,
        manufacturer,
        model,
        protocol,
        privateHost,
        rtspPort,
        apiBaseUrl,
        username,
        password,
        firmwareVersion,
        channelLabels,
        channelPaths,
      } = req.body as {
        mdvrDeviceId?: string;
        manufacturer?: string;
        model?: string;
        protocol?: MdvrProtocolType;
        privateHost?: string;
        rtspPort?: number;
        apiBaseUrl?: string;
        username?: string;
        password?: string;
        firmwareVersion?: string;
        channelLabels?: string[];
        channelPaths?: string[];
      };

      if (!mdvrDeviceId?.trim()) {
        res.status(400).json({ error: 'mdvrDeviceId is required.' });
        return;
      }

      const mdvr = hardwareRepo.registerMdvrDevice({
        mdvrDeviceId,
        manufacturer: manufacturer || '4CH Mobile MDVR',
        model: model || '4G-MDVR',
        protocol: protocol || 'rtsp',
        privateHost,
        rtspPort,
        apiBaseUrl,
        username,
        password,
        firmwareVersion,
        channelLabels,
        channelPaths,
      });
      res.status(201).json({ mdvr });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.put(
  '/mdvr-devices/:id/channels',
  verifyToken,
  requireRole('fleet_admin'),
  (req, res) => {
    try {
      const { channels } = req.body as {
        channels?: Array<{
          channelNumber: 1 | 2 | 3 | 4;
          label?: string;
          enabled?: boolean;
          streamPath?: string;
          subStreamPath?: string;
          preferredQuality?: CctvQualityProfile;
        }>;
      };
      if (!Array.isArray(channels)) {
        res.status(400).json({ error: 'channels array is required.' });
        return;
      }
      const mdvr = hardwareRepo.updateMdvrChannels(paramStr(req.params.id), channels);
      res.json({ mdvr });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.post(
  '/mdvr-devices/:id/test-channel/:ch',
  verifyToken,
  requireRole('fleet_admin'),
  async (req, res) => {
    const chNum = Number(req.params.ch);
    if (![1, 2, 3, 4].includes(chNum)) {
      res.status(400).json({ error: 'Channel must be 1, 2, 3, or 4.' });
      return;
    }
    const result = await mediaGatewayService.testChannelConnectivity(
      paramStr(req.params.id),
      chNum as 1 | 2 | 3 | 4
    );
    realTelemetryProcessor.broadcastOverviewStatus();
    res.json(result);
  }
);

// ---- Atomic Device Assignment & Replacement ----
hardwareRouter.get('/assignments', verifyToken, (req, res) => {
  const vehicleId = req.query.vehicleId as string | undefined;
  res.json({ assignments: hardwareRepo.listAssignments(vehicleId) });
});

hardwareRouter.post(
  '/assignments',
  verifyToken,
  requireRole('fleet_admin'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { vehicleId, deviceType, deviceRecordId } = req.body as {
        vehicleId?: string;
        deviceType?: 'gps' | 'mdvr';
        deviceRecordId?: string;
      };
      if (
        !vehicleId ||
        !deviceRecordId ||
        (deviceType !== 'gps' && deviceType !== 'mdvr')
      ) {
        res.status(400).json({
          error: 'vehicleId, deviceType ("gps"|"mdvr"), and deviceRecordId required.',
        });
        return;
      }
      const vehicle = hardwareRepo.assignDeviceToVehicle(
        vehicleId,
        deviceType,
        deviceRecordId,
        req.user?.email || 'admin',
        false
      );
      realTelemetryProcessor.broadcastRealVehicleUpdate(vehicle);
      res.json({ vehicle });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.post(
  '/assignments/replace',
  verifyToken,
  requireRole('fleet_admin'),
  (req: AuthenticatedRequest, res) => {
    try {
      const { vehicleId, deviceType, deviceRecordId, reason } = req.body as {
        vehicleId?: string;
        deviceType?: 'gps' | 'mdvr';
        deviceRecordId?: string;
        reason?: string;
      };
      if (
        !vehicleId ||
        !deviceRecordId ||
        (deviceType !== 'gps' && deviceType !== 'mdvr')
      ) {
        res.status(400).json({
          error: 'vehicleId, deviceType ("gps"|"mdvr"), and deviceRecordId required.',
        });
        return;
      }
      const vehicle = hardwareRepo.assignDeviceToVehicle(
        vehicleId,
        deviceType,
        deviceRecordId,
        req.user?.email || 'admin',
        true,
        reason
      );
      realTelemetryProcessor.broadcastRealVehicleUpdate(vehicle);
      res.json({ vehicle });
    } catch (err) {
      sendMappedError(res, err);
    }
  }
);

hardwareRouter.delete(
  '/assignments',
  verifyToken,
  requireRole('fleet_admin'),
  (req: AuthenticatedRequest, res) => {
    const { vehicleId, deviceType, reason } = req.body as {
      vehicleId?: string;
      deviceType?: 'gps' | 'mdvr';
      reason?: string;
    };
    if (!vehicleId || (deviceType !== 'gps' && deviceType !== 'mdvr')) {
      res.status(400).json({ error: 'vehicleId and deviceType required.' });
      return;
    }
    hardwareRepo.unassignDeviceFromVehicle(
      vehicleId,
      deviceType,
      req.user?.email || 'admin',
      reason
    );
    realTelemetryProcessor.broadcastOverviewStatus();
    res.json({ unassigned: true });
  }
);

// ---- Real GPS Hardware Ingestion (Device Secret / HMAC Protected) ----
function handleHttpGpsIngest(req: express.Request, res: express.Response): void {
  const authHeader = req.headers.authorization;
  const bearerSecret = authHeader?.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';
  const presentedSecret =
    (req.headers['x-device-key'] as string | undefined)?.trim() ||
    bearerSecret ||
    '';
  const hmacHeader =
    (req.headers['x-hmac-signature'] as string | undefined)?.trim() || '';
  const rawBody = JSON.stringify(req.body);

  const items = Array.isArray(req.body)
    ? (req.body as RawHttpGpsPayload[])
    : [req.body as RawHttpGpsPayload];

  if (items.length === 0 || !items[0]) {
    res.status(400).json({ error: 'Empty GPS payload.' });
    return;
  }

  const clientIp =
    (req.headers['x-forwarded-for'] as string | undefined)
      ?.split(',')[0]
      ?.trim() ||
    req.socket.remoteAddress ||
    undefined;

  const results = items.map((item) =>
    gpsAdapterManager.httpAdapter.handlePayload(
      item,
      presentedSecret,
      rawBody,
      hmacHeader,
      clientIp
    )
  );

  if (items.length === 1) {
    const r = results[0];
    if (!r.accepted) {
      res.status(r.httpStatus).json({ accepted: false, error: r.reason });
      return;
    }
    res.json({
      accepted: true,
      vehicleCode: r.vehicle?.vehicleCode,
      registrationNumber: r.vehicle?.registrationNumber,
      movementStatus: r.vehicle?.latestPosition?.movementStatus,
      serverTimestamp: r.vehicle?.latestPosition?.serverTimestamp,
    });
    return;
  }

  res.json({
    acceptedCount: results.filter((r) => r.accepted).length,
    rejectedCount: results.filter((r) => !r.accepted).length,
    results: results.map((r) => ({
      accepted: r.accepted,
      reason: r.reason,
      vehicleCode: r.vehicle?.vehicleCode,
    })),
  });
}

hardwareRouter.post('/gps/ingest', ingestRateLimiter, handleHttpGpsIngest);
hardwareRouter.post(
  '/gps/webhook/:vendor',
  ingestRateLimiter,
  handleHttpGpsIngest
);

// ---- Authenticated 4-Channel CCTV Stream Authorization & Tokenized Proxy ----
hardwareRouter.post(
  '/cctv/authorize',
  verifyToken,
  cctvRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const { vehicleId, channelNumber, quality } = req.body as {
      vehicleId?: string;
      channelNumber?: number;
      quality?: CctvQualityProfile;
    };

    const chNum = Number(channelNumber);
    if (!vehicleId || ![1, 2, 3, 4].includes(chNum)) {
      res.status(400).json({
        error: 'vehicleId and channelNumber (1..4) are required.',
      });
      return;
    }

    const authRes = await mediaGatewayService.authorizeChannelStream({
      vehicleId,
      channelNumber: chNum as 1 | 2 | 3 | 4,
      quality: quality === 'sub' ? 'sub' : 'main',
      user: req.user,
      ipAddress: getClientIp(req),
    });

    res.json(authRes);
  }
);

hardwareRouter.post('/cctv/stop', verifyToken, (req: AuthenticatedRequest, res) => {
  const { sessionId } = req.body as { sessionId?: string };
  if (sessionId) {
    mediaGatewayService.stopSession(sessionId, getClientIp(req));
  }
  res.json({ stopped: true });
});

hardwareRouter.post(
  '/cctv/proxy/:token/whep',
  express.text({ type: ['application/sdp', 'text/plain'], limit: '1mb' }),
  async (req, res) => {
    await mediaGatewayService.proxyWhepSignaling(req, res);
  }
);

hardwareRouter.get('/cctv/proxy/:token/hls/*', async (req, res) => {
  await mediaGatewayService.proxyHlsResource(req, res);
});
