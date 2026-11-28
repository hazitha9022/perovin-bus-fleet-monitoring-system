import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import type {
  CctvAccessLogRecord,
  CctvChannelConfig,
  CctvQualityProfile,
  ConnectionEventRecord,
  DeviceAssignmentRecord,
  DeviceHealthLogRecord,
  GpsNetworkType,
  GpsProtocolAdapterId,
  LatestVehiclePosition,
  MdvrProtocolType,
  RegisteredVehicleRecord,
  SystemOperatingMode,
} from '../../src/types/hardware';
import type { UserRole } from '../../src/types/bustrack';
import { SEED_ROUTES } from '../../src/data/seedData';
import {
  encryptSecret,
  generateDeviceSecret,
  hashDeviceSecret,
  hashPassword,
  redactGpsDevice,
  redactMdvrDevice,
  verifyDeviceSecret,
  type InternalGpsDeviceRecord,
  type InternalMdvrDeviceRecord,
} from '../security/crypto';
import {
  CCTVAccessLogModel,
  ConnectionEventModel,
  DeviceAssignmentModel,
  DeviceHealthLogModel,
  GPSDeviceModel,
  LatestVehiclePositionModel,
  LocationPointModel,
  MDVRDeviceModel,
  VehicleModel,
} from '../models/schemas';

export interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarInitials: string;
  passwordHash: string;
}

export interface BufferedTelemetryPoint {
  vehicleId: string;
  gpsDeviceId: string;
  imei: string;
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  engineOn: boolean;
  accuracyMeters: number | null;
  signalQuality: string;
  protocol: string;
  gpsTimestamp: number;
  serverTimestamp: number;
}

interface PersistedSnapshot {
  mode: SystemOperatingMode;
  users: StoredUserRecord[];
  vehicles: RegisteredVehicleRecord[];
  gpsDevices: InternalGpsDeviceRecord[];
  mdvrDevices: InternalMdvrDeviceRecord[];
  assignments: DeviceAssignmentRecord[];
  latestPositions: Record<string, LatestVehiclePosition>;
  telemetryHistory: Record<string, BufferedTelemetryPoint[]>;
  connectionEvents: ConnectionEventRecord[];
  healthLogs: DeviceHealthLogRecord[];
  cctvAccessLogs: CctvAccessLogRecord[];
}

const DEFAULT_CHANNEL_LABELS = [
  'Camera 01 — Front View',
  'Camera 02 — Passenger Cabin View',
  'Camera 03 — Rear View',
  'Camera 04 — Interior / Door View',
];

function createDefaultUsers(): StoredUserRecord[] {
  const adminPw = process.env.DEFAULT_ADMIN_PASSWORD || 'LalAdmin@2026';
  const viewerPw = process.env.DEFAULT_VIEWER_PASSWORD || 'LalViewer@2026';
  return [
    {
      id: 'usr-lal-admin',
      name: 'Roshan Senanayake (Fleet Director)',
      email: 'fleet@ashokleyland.lk',
      phone: '+94 77 275 0230',
      role: 'fleet_admin',
      avatarInitials: 'RS',
      passwordHash: hashPassword(adminPw),
    },
    {
      id: 'usr-lal-viewer',
      name: 'Chathura Fernando (Control Room)',
      email: 'viewer@ashokleyland.lk',
      phone: '+94 76 310 9900',
      role: 'fleet_viewer',
      avatarInitials: 'CF',
      passwordHash: hashPassword(viewerPw),
    },
  ];
}

function buildDefaultChannels(
  mdvrId: string,
  mdvrDeviceId: string,
  customLabels?: string[],
  customPaths?: string[]
): CctvChannelConfig[] {
  const safeCode = mdvrDeviceId.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  return ([1, 2, 3, 4] as const).map((chNum, idx) => ({
    id: `${mdvrId}-ch-${chNum}`,
    mdvrId,
    channelNumber: chNum,
    label: customLabels?.[idx]?.trim() || DEFAULT_CHANNEL_LABELS[idx],
    enabled: true,
    streamPath: customPaths?.[idx]?.trim() || `${safeCode}/ch${chNum}`,
    subStreamPath: `${safeCode}/ch${chNum}_sub`,
    preferredQuality: 'main' as CctvQualityProfile,
    status: 'offline',
    lastFrameAt: null,
    lastError: null,
  }));
}

export class HardwareRepository {
  private stateFilePath: string;
  private mode: SystemOperatingMode;
  private users: StoredUserRecord[];
  private vehicles = new Map<string, RegisteredVehicleRecord>();
  private gpsDevices = new Map<string, InternalGpsDeviceRecord>();
  private mdvrDevices = new Map<string, InternalMdvrDeviceRecord>();
  private assignments: DeviceAssignmentRecord[] = [];
  private latestPositions = new Map<string, LatestVehiclePosition>();
  private telemetryHistory = new Map<string, BufferedTelemetryPoint[]>();
  private telemetryWriteQueue: BufferedTelemetryPoint[] = [];
  private connectionEvents: ConnectionEventRecord[] = [];
  private healthLogs: DeviceHealthLogRecord[] = [];
  private cctvAccessLogs: CctvAccessLogRecord[] = [];
  private activeStreamCounter = new Map<string, number>(); // key = `${vehicleId}:${ch}` -> count
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  constructor(customStatePath?: string) {
    this.stateFilePath =
      customStatePath ||
      path.resolve(process.cwd(), 'server/data/perovin-hardware-state.json');
    this.mode =
      process.env.DEFAULT_SYSTEM_MODE === 'real_hardware'
        ? 'real_hardware'
        : 'demo';
    this.users = createDefaultUsers();
    this.loadFromDisk();

    this.flushTimer = setInterval(() => {
      void this.flushTelemetryQueue();
    }, 2000);
    this.flushTimer.unref?.();
  }

  private mongoConnected(): boolean {
    return mongoose.connection.readyState === 1;
  }

  public dispose(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.flushTimer) clearInterval(this.flushTimer);
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.stateFilePath)) return;
      const raw = fs.readFileSync(this.stateFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedSnapshot>;
      if (parsed.mode === 'demo' || parsed.mode === 'real_hardware') {
        this.mode = parsed.mode;
      }
      if (Array.isArray(parsed.users) && parsed.users.length > 0) {
        this.users = parsed.users;
      }
      if (Array.isArray(parsed.vehicles)) {
        for (const v of parsed.vehicles) {
          this.vehicles.set(v.id, v);
        }
      }
      if (Array.isArray(parsed.gpsDevices)) {
        for (const g of parsed.gpsDevices) {
          this.gpsDevices.set(g.id, g);
        }
      }
      if (Array.isArray(parsed.mdvrDevices)) {
        for (const m of parsed.mdvrDevices) {
          this.mdvrDevices.set(m.id, m);
        }
      }
      if (Array.isArray(parsed.assignments)) {
        this.assignments = parsed.assignments;
      }
      if (parsed.latestPositions) {
        for (const [k, pos] of Object.entries(parsed.latestPositions)) {
          this.latestPositions.set(k, pos);
        }
      }
      if (parsed.telemetryHistory) {
        for (const [k, pts] of Object.entries(parsed.telemetryHistory)) {
          this.telemetryHistory.set(k, pts);
        }
      }
      if (Array.isArray(parsed.connectionEvents)) {
        this.connectionEvents = parsed.connectionEvents.slice(0, 500);
      }
      if (Array.isArray(parsed.healthLogs)) {
        this.healthLogs = parsed.healthLogs.slice(0, 500);
      }
      if (Array.isArray(parsed.cctvAccessLogs)) {
        this.cctvAccessLogs = parsed.cctvAccessLogs.slice(0, 500);
      }
    } catch (err) {
      console.error('[HardwareStore] Failed loading persisted state:', err);
    }
  }

  private schedulePersist(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNowSync();
    }, 150);
    this.saveTimer.unref?.();
  }

  public persistNowSync(): void {
    try {
      const dir = path.dirname(this.stateFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const snapshot: PersistedSnapshot = {
        mode: this.mode,
        users: this.users,
        vehicles: Array.from(this.vehicles.values()),
        gpsDevices: Array.from(this.gpsDevices.values()),
        mdvrDevices: Array.from(this.mdvrDevices.values()),
        assignments: this.assignments.slice(0, 1000),
        latestPositions: Object.fromEntries(this.latestPositions.entries()),
        telemetryHistory: Object.fromEntries(this.telemetryHistory.entries()),
        connectionEvents: this.connectionEvents.slice(0, 500),
        healthLogs: this.healthLogs.slice(0, 500),
        cctvAccessLogs: this.cctvAccessLogs.slice(0, 500),
      };
      const tmp = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmp, this.stateFilePath);
    } catch (err) {
      console.error('[HardwareStore] Persist error:', err);
    }
  }

  // ---- System Mode ----
  public getMode(): SystemOperatingMode {
    return this.mode;
  }

  public setMode(
    nextMode: SystemOperatingMode,
    actorEmail: string
  ): SystemOperatingMode {
    if (this.mode !== nextMode) {
      this.mode = nextMode;
      this.recordConnectionEvent({
        entityType: 'system',
        entityId: 'perovin-platform',
        vehicleId: null,
        eventType: 'MODE_SWITCH',
        severity: 'info',
        message: `System operating mode changed to ${nextMode.toUpperCase()} by ${actorEmail}.`,
      });
      this.schedulePersist();
    }
    return this.mode;
  }

  // ---- Users ----
  public findUserByIdentifier(identifier: string): StoredUserRecord | undefined {
    const q = identifier.trim().toLowerCase();
    return this.users.find(
      (u) =>
        u.email.toLowerCase() === q ||
        u.phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))
    );
  }

  public findUserById(id: string): StoredUserRecord | undefined {
    return this.users.find((u) => u.id === id);
  }

  public getPublicUsers() {
    return this.users.map(({ passwordHash: _p, ...rest }) => rest);
  }

  // ---- Hardware Status Computation ----
  private computeVehicleHardwareStatus(
    vehicle: RegisteredVehicleRecord
  ): RegisteredVehicleRecord['hardwareStatus'] {
    if (!vehicle.gpsDeviceId && !vehicle.mdvrDeviceId) return 'unassigned';
    const gps = vehicle.gpsDeviceId
      ? this.gpsDevices.get(vehicle.gpsDeviceId)
      : null;
    const mdvr = vehicle.mdvrDeviceId
      ? this.mdvrDevices.get(vehicle.mdvrDeviceId)
      : null;

    const gpsOk = gps?.connectionStatus === 'connected';
    const mdvrOk = mdvr?.connectionStatus === 'connected';
    if (gps && mdvr) {
      if (gpsOk && mdvrOk) return 'online';
      if (gpsOk || mdvrOk || gps.connectionStatus === 'signal_weak') {
        return 'partial';
      }
      return 'offline';
    }
    if (gps) {
      return gpsOk
        ? 'online'
        : gps.connectionStatus === 'signal_weak'
          ? 'partial'
          : 'offline';
    }
    if (mdvr) {
      return mdvrOk ? 'online' : 'offline';
    }
    return 'unassigned';
  }

  public enrichVehicle(v: RegisteredVehicleRecord): RegisteredVehicleRecord {
    const gps = v.gpsDeviceId ? this.gpsDevices.get(v.gpsDeviceId) || null : null;
    const mdvr = v.mdvrDeviceId
      ? this.mdvrDevices.get(v.mdvrDeviceId) || null
      : null;
    const latestPosition = this.latestPositions.get(v.id) || null;
    const hardwareStatus = this.computeVehicleHardwareStatus(v);
    return {
      ...v,
      hardwareStatus,
      latestPosition,
      gpsDevice: gps ? redactGpsDevice(gps) : null,
      mdvrDevice: mdvr ? redactMdvrDevice(mdvr) : null,
    };
  }

  // ---- Vehicle CRUD ----
  public listVehicles(): RegisteredVehicleRecord[] {
    return Array.from(this.vehicles.values())
      .map((v) => this.enrichVehicle(v))
      .sort((a, b) => a.vehicleCode.localeCompare(b.vehicleCode));
  }

  public getVehicle(id: string): RegisteredVehicleRecord | null {
    const v = this.vehicles.get(id);
    return v ? this.enrichVehicle(v) : null;
  }

  public registerVehicle(input: {
    vehicleCode: string;
    registrationNumber: string;
    model: string;
    routeId: string;
  }): RegisteredVehicleRecord {
    const code = input.vehicleCode.trim().toUpperCase();
    const plate = input.registrationNumber.trim().toUpperCase().replace(/\s+/g, ' ');
    for (const existing of this.vehicles.values()) {
      if (existing.vehicleCode === code) {
        throw new Error(`DUPLICATE:Vehicle ID "${code}" already exists.`);
      }
      if (existing.registrationNumber === plate) {
        throw new Error(
          `DUPLICATE:Registration plate "${plate}" is already registered.`
        );
      }
    }

    const route =
      SEED_ROUTES.find((r) => r.id === input.routeId) || SEED_ROUTES[0];
    const now = Date.now();
    const record: RegisteredVehicleRecord = {
      id: `veh-${crypto.randomUUID().slice(0, 8)}`,
      vehicleCode: code,
      registrationNumber: plate,
      model: input.model.trim() || 'LAL Viking 54-Seater',
      routeId: route?.id || 'route-01',
      routeName: route?.name || 'Colombo - Kandy (A1)',
      routeNumber: route?.routeNumber || '01',
      gpsDeviceId: null,
      mdvrDeviceId: null,
      cameraCount: 4,
      hardwareStatus: 'unassigned',
      latestPosition: null,
      createdAt: now,
      updatedAt: now,
    };

    this.vehicles.set(record.id, record);
    this.schedulePersist();
    if (this.mongoConnected()) {
      void VehicleModel.create(record).catch(() => {});
    }
    return this.enrichVehicle(record);
  }

  public updateVehicle(
    id: string,
    patch: Partial<Pick<RegisteredVehicleRecord, 'registrationNumber' | 'model' | 'routeId'>>
  ): RegisteredVehicleRecord {
    const existing = this.vehicles.get(id);
    if (!existing) throw new Error('NOT_FOUND:Vehicle not found.');

    if (patch.registrationNumber) {
      const normalized = patch.registrationNumber.trim().toUpperCase().replace(/\s+/g, ' ');
      for (const other of this.vehicles.values()) {
        if (other.id !== id && other.registrationNumber === normalized) {
          throw new Error(
            `DUPLICATE:Registration plate "${normalized}" is already in use.`
          );
        }
      }
      existing.registrationNumber = normalized;
    }
    if (patch.model) existing.model = patch.model.trim();
    if (patch.routeId) {
      const route = SEED_ROUTES.find((r) => r.id === patch.routeId);
      if (route) {
        existing.routeId = route.id;
        existing.routeName = route.name;
        existing.routeNumber = route.routeNumber;
      }
    }
    existing.updatedAt = Date.now();
    this.schedulePersist();
    if (this.mongoConnected()) {
      void VehicleModel.updateOne({ id }, existing).catch(() => {});
    }
    return this.enrichVehicle(existing);
  }

  public deleteVehicle(id: string, actorEmail: string): void {
    const existing = this.vehicles.get(id);
    if (!existing) throw new Error('NOT_FOUND:Vehicle not found.');
    if (existing.gpsDeviceId) {
      this.unassignDeviceFromVehicle(id, 'gps', actorEmail, 'Vehicle removed');
    }
    if (existing.mdvrDeviceId) {
      this.unassignDeviceFromVehicle(id, 'mdvr', actorEmail, 'Vehicle removed');
    }
    this.vehicles.delete(id);
    this.latestPositions.delete(id);
    this.schedulePersist();
    if (this.mongoConnected()) {
      void VehicleModel.deleteOne({ id }).catch(() => {});
    }
  }

  // ---- GPS Device CRUD ----
  public listGpsDevices() {
    return Array.from(this.gpsDevices.values()).map(redactGpsDevice);
  }

  public getInternalGpsDeviceByImei(
    imei: string
  ): InternalGpsDeviceRecord | undefined {
    const clean = imei.trim();
    for (const dev of this.gpsDevices.values()) {
      if (dev.imei === clean) return dev;
    }
    return undefined;
  }

  public getInternalGpsDeviceById(
    id: string
  ): InternalGpsDeviceRecord | undefined {
    return this.gpsDevices.get(id);
  }

  public registerGpsDevice(input: {
    imei: string;
    manufacturer: string;
    model: string;
    protocol: GpsProtocolAdapterId;
    networkType?: GpsNetworkType;
    wifiSsid?: string;
    localIp?: string;
    simNumber?: string;
    customAuthSecret?: string;
  }) {
    const cleanImei = input.imei.trim();
    if (!/^[a-zA-Z0-9_:-]{4,32}$/.test(cleanImei)) {
      throw new Error(
        'VALIDATION:GPS Device ID / MAC / IMEI must be 4-32 characters (letters, digits, :, _, -).'
      );
    }
    if (this.getInternalGpsDeviceByImei(cleanImei)) {
      throw new Error(`DUPLICATE:GPS IMEI "${cleanImei}" is already registered.`);
    }

    const secretPair = input.customAuthSecret
      ? {
          plainSecret: input.customAuthSecret.trim(),
          secretHash: hashDeviceSecret(input.customAuthSecret.trim()),
          last4: input.customAuthSecret.trim().slice(-4),
        }
      : generateDeviceSecret();

    const now = Date.now();
    const netType: GpsNetworkType =
      input.networkType ||
      (input.protocol === 'wifi_http_json' || input.protocol === 'wifi_udp'
        ? 'wifi'
        : 'cellular_sim');

    const dev: InternalGpsDeviceRecord = {
      id: `gps-${crypto.randomUUID().slice(0, 8)}`,
      imei: cleanImei,
      manufacturer: input.manufacturer.trim() || 'ESP32 / Generic Hardware',
      model: input.model.trim() || 'Wi-Fi GPS Module',
      protocol: input.protocol,
      networkType: netType,
      wifiSsid: input.wifiSsid?.trim() || '',
      localIp: input.localIp?.trim() || '',
      wifiRssiDbm: null,
      simNumber: input.simNumber?.trim() || '',
      authSecretHash: secretPair.secretHash,
      authKeyLast4: secretPair.last4,
      signalQuality: 'none',
      satellites: 0,
      accuracyMeters: null,
      connectionStatus: 'offline',
      assignedVehicleId: null,
      lastSeenAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };

    this.gpsDevices.set(dev.id, dev);
    this.schedulePersist();
    if (this.mongoConnected()) {
      void GPSDeviceModel.create(dev).catch(() => {});
    }
    return {
      device: redactGpsDevice(dev),
      plainAuthSecret: secretPair.plainSecret,
    };
  }

  public rotateGpsDeviceSecret(gpsId: string) {
    const dev = this.gpsDevices.get(gpsId);
    if (!dev) throw new Error('NOT_FOUND:GPS device not found.');
    const next = generateDeviceSecret();
    dev.authSecretHash = next.secretHash;
    dev.authKeyLast4 = next.last4;
    dev.updatedAt = Date.now();
    this.schedulePersist();
    if (this.mongoConnected()) {
      void GPSDeviceModel.updateOne(
        { id: gpsId },
        { authSecretHash: next.secretHash, authKeyLast4: next.last4 }
      ).catch(() => {});
    }
    return { device: redactGpsDevice(dev), plainAuthSecret: next.plainSecret };
  }

  public provisionOrRefreshGpsDevice(input: {
    deviceId: string;
    manufacturer?: string;
    model?: string;
    protocol?: GpsProtocolAdapterId;
    wifiSsid?: string;
    localIp?: string;
    wifiRssiDbm?: number | null;
    existingDeviceKey?: string;
  }) {
    const cleanId = input.deviceId.trim();
    if (!/^[a-zA-Z0-9_-]{6,32}$/.test(cleanId)) {
      throw new Error(
        'VALIDATION:deviceId must be 6-32 characters using letters, digits, _ or - (no colons).'
      );
    }

    const now = Date.now();
    const existing = this.getInternalGpsDeviceByImei(cleanId);

    if (!existing) {
      const created = this.registerGpsDevice({
        imei: cleanId,
        manufacturer: input.manufacturer || 'ESP32-C3 + u-blox',
        model: input.model || 'BusTracker-C3 v4.1',
        protocol: input.protocol || 'wifi_http_json',
        networkType: 'wifi',
        wifiSsid: input.wifiSsid,
        localIp: input.localIp,
      });
      const dev = this.gpsDevices.get(created.device.id)!;
      if (typeof input.wifiRssiDbm === 'number' && Number.isFinite(input.wifiRssiDbm)) {
        dev.wifiRssiDbm = input.wifiRssiDbm;
      }
      dev.connectionStatus = 'no_gps_fix';
      dev.lastSeenAt = now;
      dev.lastError = null;
      dev.updatedAt = now;
      this.recordConnectionEvent({
        entityType: 'gps',
        entityId: dev.imei,
        vehicleId: null,
        eventType: 'CONNECTED',
        severity: 'info',
        message: `Zero-touch provisioned GPS module ${dev.imei} (${dev.localIp || 'Wi-Fi'}) awaiting bus assignment.`,
      });
      this.schedulePersist();
      return {
        device: redactGpsDevice(dev),
        plainAuthSecret: created.plainAuthSecret,
        alreadyRegistered: false,
        assignedVehicle: null as RegisteredVehicleRecord | null,
      };
    }

    if (input.wifiSsid?.trim()) existing.wifiSsid = input.wifiSsid.trim();
    if (input.localIp?.trim()) existing.localIp = input.localIp.trim();
    if (typeof input.wifiRssiDbm === 'number' && Number.isFinite(input.wifiRssiDbm)) {
      existing.wifiRssiDbm = input.wifiRssiDbm;
    }
    if (input.model?.trim()) existing.model = input.model.trim();
    existing.lastSeenAt = now;
    existing.updatedAt = now;

    const assignedVehicle = existing.assignedVehicleId
      ? this.getVehicle(existing.assignedVehicleId)
      : null;

    if (
      input.existingDeviceKey &&
      verifyDeviceSecret(input.existingDeviceKey, existing.authSecretHash)
    ) {
      this.schedulePersist();
      return {
        device: redactGpsDevice(existing),
        plainAuthSecret: null as string | null,
        alreadyRegistered: true,
        assignedVehicle,
      };
    }

    const rotated = this.rotateGpsDeviceSecret(existing.id);
    this.recordConnectionEvent({
      entityType: 'gps',
      entityId: existing.imei,
      vehicleId: existing.assignedVehicleId,
      eventType: 'CONNECTED',
      severity: 'info',
      message: `Re-provisioned GPS module ${existing.imei} with a fresh device key.`,
    });
    return {
      device: rotated.device,
      plainAuthSecret: rotated.plainAuthSecret as string | null,
      alreadyRegistered: true,
      assignedVehicle,
    };
  }

  public touchUnassignedGpsDevice(
    gpsId: string,
    info: {
      fixValid: boolean;
      satellites: number;
      accuracyMeters: number | null;
      signalQuality: InternalGpsDeviceRecord['signalQuality'];
      wifiRssiDbm?: number | null;
      wifiSsid?: string;
      localIp?: string;
    }
  ): void {
    const gps = this.gpsDevices.get(gpsId);
    if (!gps) return;
    const prevStatus = gps.connectionStatus;
    const nextStatus = info.fixValid ? 'connected' : 'no_gps_fix';
    gps.connectionStatus = nextStatus;
    gps.satellites = info.satellites;
    gps.accuracyMeters = info.accuracyMeters;
    gps.signalQuality = info.signalQuality;
    if (info.wifiRssiDbm !== undefined && info.wifiRssiDbm !== null) {
      gps.wifiRssiDbm = info.wifiRssiDbm;
    }
    if (info.wifiSsid) gps.wifiSsid = info.wifiSsid;
    if (info.localIp) gps.localIp = info.localIp;
    gps.lastSeenAt = Date.now();
    gps.lastError = null;
    gps.updatedAt = gps.lastSeenAt;

    if (prevStatus !== nextStatus && prevStatus === 'offline') {
      this.recordConnectionEvent({
        entityType: 'gps',
        entityId: gps.imei,
        vehicleId: null,
        eventType: nextStatus === 'connected' ? 'CONNECTED' : 'NO_GPS_FIX',
        severity: 'info',
        message: `Unassigned GPS module ${gps.imei} is online and awaiting bus claim.`,
      });
    }
    this.schedulePersist();
  }

  // ---- MDVR Device & 4-Channel Config CRUD ----
  public listMdvrDevices() {
    return Array.from(this.mdvrDevices.values()).map(redactMdvrDevice);
  }

  public getInternalMdvrById(id: string): InternalMdvrDeviceRecord | undefined {
    return this.mdvrDevices.get(id);
  }

  public registerMdvrDevice(input: {
    mdvrDeviceId: string;
    manufacturer: string;
    model: string;
    protocol: MdvrProtocolType;
    privateHost?: string;
    rtspPort?: number;
    apiBaseUrl?: string;
    username?: string;
    password?: string;
    firmwareVersion?: string;
    channelLabels?: string[];
    channelPaths?: string[];
  }) {
    const code = input.mdvrDeviceId.trim();
    if (!code) throw new Error('VALIDATION:MDVR Device ID is required.');
    for (const existing of this.mdvrDevices.values()) {
      if (existing.mdvrDeviceId === code) {
        throw new Error(`DUPLICATE:MDVR ID "${code}" is already registered.`);
      }
    }

    const id = `mdvr-${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();
    const credsPayload =
      input.username || input.password
        ? encryptSecret(
            JSON.stringify({
              username: input.username || '',
              password: input.password || '',
            })
          )
        : null;

    const mdvr: InternalMdvrDeviceRecord = {
      id,
      mdvrDeviceId: code,
      manufacturer: input.manufacturer.trim() || 'Generic MDVR',
      model: input.model.trim() || '4CH-4G-MDVR',
      protocol: input.protocol,
      privateHost: input.privateHost?.trim() || '',
      rtspPort: Number(input.rtspPort) || 554,
      apiBaseUrl: input.apiBaseUrl?.trim() || '',
      encryptedCredentials: credsPayload,
      hasCredentials: Boolean(credsPayload),
      totalChannels: 4,
      firmwareVersion: input.firmwareVersion?.trim() || '',
      connectionStatus: 'disconnected',
      assignedVehicleId: null,
      channels: buildDefaultChannels(
        id,
        code,
        input.channelLabels,
        input.channelPaths
      ),
      lastHeartbeatAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };

    this.mdvrDevices.set(id, mdvr);
    this.schedulePersist();
    if (this.mongoConnected()) {
      void MDVRDeviceModel.create(mdvr).catch(() => {});
    }
    return redactMdvrDevice(mdvr);
  }

  public updateMdvrChannels(
    mdvrId: string,
    channelsPatch: Array<{
      channelNumber: 1 | 2 | 3 | 4;
      label?: string;
      enabled?: boolean;
      streamPath?: string;
      subStreamPath?: string;
      preferredQuality?: CctvQualityProfile;
    }>
  ) {
    const mdvr = this.mdvrDevices.get(mdvrId);
    if (!mdvr) throw new Error('NOT_FOUND:MDVR device not found.');

    for (const patch of channelsPatch) {
      const ch = mdvr.channels.find(
        (c) => c.channelNumber === patch.channelNumber
      );
      if (!ch) continue;
      if (typeof patch.label === 'string' && patch.label.trim()) {
        ch.label = patch.label.trim();
      }
      if (typeof patch.enabled === 'boolean') ch.enabled = patch.enabled;
      if (typeof patch.streamPath === 'string') {
        ch.streamPath = patch.streamPath.trim();
      }
      if (typeof patch.subStreamPath === 'string') {
        ch.subStreamPath = patch.subStreamPath.trim();
      }
      if (
        patch.preferredQuality === 'main' ||
        patch.preferredQuality === 'sub'
      ) {
        ch.preferredQuality = patch.preferredQuality;
      }
    }
    mdvr.updatedAt = Date.now();
    this.schedulePersist();
    if (this.mongoConnected()) {
      void MDVRDeviceModel.updateOne(
        { id: mdvrId },
        { channels: mdvr.channels, updatedAt: mdvr.updatedAt }
      ).catch(() => {});
    }
    return redactMdvrDevice(mdvr);
  }

  public updateMdvrStatus(
    mdvrId: string,
    status: InternalMdvrDeviceRecord['connectionStatus'],
    lastError: string | null = null
  ): void {
    const mdvr = this.mdvrDevices.get(mdvrId);
    if (!mdvr) return;
    const prev = mdvr.connectionStatus;
    mdvr.connectionStatus = status;
    mdvr.lastError = lastError;
    if (status === 'connected') mdvr.lastHeartbeatAt = Date.now();
    mdvr.updatedAt = Date.now();
    if (prev !== status) {
      this.recordConnectionEvent({
        entityType: 'mdvr',
        entityId: mdvr.mdvrDeviceId,
        vehicleId: mdvr.assignedVehicleId,
        eventType:
          status === 'connected'
            ? 'CONNECTED'
            : status === 'reconnecting'
              ? 'RECONNECTING'
              : 'DISCONNECTED',
        severity: status === 'connected' ? 'info' : 'warning',
        message: `MDVR ${mdvr.mdvrDeviceId} status changed to ${status.toUpperCase()}${
          lastError ? `: ${lastError}` : ''
        }`,
      });
    }
    this.schedulePersist();
  }

  public updateChannelStatus(
    mdvrId: string,
    channelNumber: 1 | 2 | 3 | 4,
    status: CctvChannelConfig['status'],
    lastError: string | null = null
  ): void {
    const mdvr = this.mdvrDevices.get(mdvrId);
    if (!mdvr) return;
    const ch = mdvr.channels.find((c) => c.channelNumber === channelNumber);
    if (!ch) return;
    const prev = ch.status;
    ch.status = status;
    ch.lastError = lastError;
    if (status === 'live') ch.lastFrameAt = Date.now();
    if (prev !== status) {
      this.recordConnectionEvent({
        entityType: 'cctv',
        entityId: `${mdvr.mdvrDeviceId}:ch${channelNumber}`,
        vehicleId: mdvr.assignedVehicleId,
        eventType: status === 'live' ? 'CAMERA_ONLINE' : 'CAMERA_OFFLINE',
        severity: status === 'live' ? 'info' : 'error',
        message: `${ch.label} on MDVR ${mdvr.mdvrDeviceId} is ${status.toUpperCase()}${
          lastError ? ` (${lastError})` : ''
        }`,
      });
    }
    this.schedulePersist();
  }

  // ---- Atomic Device Assignment & Replacement (Anti-Misassociation Guard) ----
  public assignDeviceToVehicle(
    vehicleId: string,
    deviceType: 'gps' | 'mdvr',
    deviceRecordId: string,
    actorEmail: string,
    replaceExisting = false,
    reason?: string
  ): RegisteredVehicleRecord {
    const vehicle = this.vehicles.get(vehicleId);
    if (!vehicle) throw new Error('NOT_FOUND:Target vehicle does not exist.');

    if (deviceType === 'gps') {
      const gps = this.gpsDevices.get(deviceRecordId);
      if (!gps) throw new Error('NOT_FOUND:GPS device does not exist.');
      if (gps.assignedVehicleId && gps.assignedVehicleId !== vehicleId) {
        const owner = this.vehicles.get(gps.assignedVehicleId);
        throw new Error(
          `CONFLICT:GPS IMEI ${gps.imei} is already assigned to ${
            owner?.vehicleCode || gps.assignedVehicleId
          }. Unassign it first to prevent cross-bus contamination.`
        );
      }
      if (vehicle.gpsDeviceId && vehicle.gpsDeviceId !== deviceRecordId) {
        if (!replaceExisting) {
          throw new Error(
            `CONFLICT:Vehicle ${vehicle.vehicleCode} already has a GPS module assigned. Use replace endpoint to swap.`
          );
        }
        this.unassignDeviceFromVehicle(
          vehicleId,
          'gps',
          actorEmail,
          reason || 'Hardware replaced'
        );
      }

      if (gps.assignedVehicleId !== vehicleId) {
        vehicle.gpsDeviceId = gps.id;
        gps.assignedVehicleId = vehicleId;
        vehicle.updatedAt = Date.now();
        gps.updatedAt = Date.now();
        const rec: DeviceAssignmentRecord = {
          id: `asgn-${crypto.randomUUID().slice(0, 8)}`,
          vehicleId,
          vehicleCode: vehicle.vehicleCode,
          deviceType: 'gps',
          deviceRecordId: gps.id,
          deviceIdentifier: gps.imei,
          assignedBy: actorEmail,
          assignedAt: Date.now(),
          unassignedAt: null,
        };
        this.assignments.unshift(rec);
        if (this.mongoConnected()) {
          void DeviceAssignmentModel.create(rec).catch(() => {});
        }
        this.recordConnectionEvent({
          entityType: 'gps',
          entityId: gps.imei,
          vehicleId,
          eventType: replaceExisting ? 'DEVICE_REPLACED' : 'DEVICE_ASSIGNED',
          severity: 'info',
          message: `GPS IMEI ${gps.imei} assigned to ${vehicle.vehicleCode} (${vehicle.registrationNumber}) by ${actorEmail}.`,
        });
      }
    } else {
      const mdvr = this.mdvrDevices.get(deviceRecordId);
      if (!mdvr) throw new Error('NOT_FOUND:MDVR device does not exist.');
      if (mdvr.assignedVehicleId && mdvr.assignedVehicleId !== vehicleId) {
        const owner = this.vehicles.get(mdvr.assignedVehicleId);
        throw new Error(
          `CONFLICT:MDVR ${mdvr.mdvrDeviceId} is already assigned to ${
            owner?.vehicleCode || mdvr.assignedVehicleId
          }. Unassign it first.`
        );
      }
      if (vehicle.mdvrDeviceId && vehicle.mdvrDeviceId !== deviceRecordId) {
        if (!replaceExisting) {
          throw new Error(
            `CONFLICT:Vehicle ${vehicle.vehicleCode} already has an MDVR unit assigned. Use replace endpoint to swap.`
          );
        }
        this.unassignDeviceFromVehicle(
          vehicleId,
          'mdvr',
          actorEmail,
          reason || 'Hardware replaced'
        );
      }

      if (mdvr.assignedVehicleId !== vehicleId) {
        vehicle.mdvrDeviceId = mdvr.id;
        mdvr.assignedVehicleId = vehicleId;
        vehicle.updatedAt = Date.now();
        mdvr.updatedAt = Date.now();
        const rec: DeviceAssignmentRecord = {
          id: `asgn-${crypto.randomUUID().slice(0, 8)}`,
          vehicleId,
          vehicleCode: vehicle.vehicleCode,
          deviceType: 'mdvr',
          deviceRecordId: mdvr.id,
          deviceIdentifier: mdvr.mdvrDeviceId,
          assignedBy: actorEmail,
          assignedAt: Date.now(),
          unassignedAt: null,
        };
        this.assignments.unshift(rec);
        if (this.mongoConnected()) {
          void DeviceAssignmentModel.create(rec).catch(() => {});
        }
        this.recordConnectionEvent({
          entityType: 'mdvr',
          entityId: mdvr.mdvrDeviceId,
          vehicleId,
          eventType: replaceExisting ? 'DEVICE_REPLACED' : 'DEVICE_ASSIGNED',
          severity: 'info',
          message: `MDVR ${mdvr.mdvrDeviceId} assigned to ${vehicle.vehicleCode} (${vehicle.registrationNumber}) by ${actorEmail}.`,
        });
      }
    }

    vehicle.hardwareStatus = this.computeVehicleHardwareStatus(vehicle);
    this.schedulePersist();
    return this.enrichVehicle(vehicle);
  }

  public unassignDeviceFromVehicle(
    vehicleId: string,
    deviceType: 'gps' | 'mdvr',
    _actorEmail: string,
    reason?: string
  ): void {
    const vehicle = this.vehicles.get(vehicleId);
    if (!vehicle) return;
    const now = Date.now();
    if (deviceType === 'gps' && vehicle.gpsDeviceId) {
      const gps = this.gpsDevices.get(vehicle.gpsDeviceId);
      if (gps) {
        gps.assignedVehicleId = null;
        gps.connectionStatus = 'offline';
      }
      for (const a of this.assignments) {
        if (
          a.vehicleId === vehicleId &&
          a.deviceType === 'gps' &&
          a.unassignedAt === null
        ) {
          a.unassignedAt = now;
          a.replaceReason = reason;
        }
      }
      vehicle.gpsDeviceId = null;
    } else if (deviceType === 'mdvr' && vehicle.mdvrDeviceId) {
      const mdvr = this.mdvrDevices.get(vehicle.mdvrDeviceId);
      if (mdvr) {
        mdvr.assignedVehicleId = null;
        mdvr.connectionStatus = 'disconnected';
      }
      for (const a of this.assignments) {
        if (
          a.vehicleId === vehicleId &&
          a.deviceType === 'mdvr' &&
          a.unassignedAt === null
        ) {
          a.unassignedAt = now;
          a.replaceReason = reason;
        }
      }
      vehicle.mdvrDeviceId = null;
    }
    vehicle.hardwareStatus = this.computeVehicleHardwareStatus(vehicle);
    this.schedulePersist();
  }

  public listAssignments(vehicleId?: string): DeviceAssignmentRecord[] {
    if (!vehicleId) return this.assignments.slice(0, 200);
    return this.assignments.filter((a) => a.vehicleId === vehicleId);
  }

  // ---- Telemetry & Latest Position Updates ----
  public saveTelemetryUpdate(
    vehicleId: string,
    gpsDevice: InternalGpsDeviceRecord,
    pos: LatestVehiclePosition,
    telemetryPoint: BufferedTelemetryPoint
  ): RegisteredVehicleRecord | null {
    const prevGpsStatus = gpsDevice.connectionStatus;
    gpsDevice.connectionStatus = !pos.fixValid
      ? 'no_gps_fix'
      : pos.signalQuality === 'weak'
        ? 'signal_weak'
        : 'connected';
    gpsDevice.signalQuality = pos.signalQuality;
    gpsDevice.satellites = pos.satellites;
    gpsDevice.accuracyMeters = pos.accuracyMeters;
    if (pos.wifiRssiDbm !== undefined && pos.wifiRssiDbm !== null) {
      gpsDevice.wifiRssiDbm = pos.wifiRssiDbm;
    }
    if (pos.wifiSsid) {
      gpsDevice.wifiSsid = pos.wifiSsid;
    }
    if (pos.localIp) {
      gpsDevice.localIp = pos.localIp;
    }
    gpsDevice.lastSeenAt = pos.serverTimestamp;
    gpsDevice.lastError = pos.fixValid ? null : 'Waiting for valid GPS satellite fix';
    gpsDevice.updatedAt = pos.serverTimestamp;

    this.gpsDevices.set(gpsDevice.id, gpsDevice);
    this.latestPositions.set(vehicleId, pos);

    const hist = this.telemetryHistory.get(vehicleId) || [];
    hist.push(telemetryPoint);
    if (hist.length > 500) hist.splice(0, hist.length - 500);
    this.telemetryHistory.set(vehicleId, hist);
    this.telemetryWriteQueue.push(telemetryPoint);
    if (this.telemetryWriteQueue.length >= 50) {
      void this.flushTelemetryQueue();
    }

    if (prevGpsStatus !== gpsDevice.connectionStatus) {
      this.recordConnectionEvent({
        entityType: 'gps',
        entityId: gpsDevice.imei,
        vehicleId,
        eventType:
          gpsDevice.connectionStatus === 'connected'
            ? 'CONNECTED'
            : gpsDevice.connectionStatus === 'signal_weak'
              ? 'SIGNAL_WEAK'
              : 'NO_GPS_FIX',
        severity: gpsDevice.connectionStatus === 'connected' ? 'info' : 'warning',
        message: `GPS IMEI ${gpsDevice.imei} state changed: ${prevGpsStatus} -> ${gpsDevice.connectionStatus}.`,
      });
    }

    const vehicle = this.vehicles.get(vehicleId);
    if (vehicle) {
      vehicle.hardwareStatus = this.computeVehicleHardwareStatus(vehicle);
      vehicle.updatedAt = pos.serverTimestamp;
      this.schedulePersist();
      if (this.mongoConnected()) {
        void LatestVehiclePositionModel.findOneAndUpdate(
          { vehicleId },
          pos,
          { upsert: true }
        ).catch(() => {});
      }
      return this.enrichVehicle(vehicle);
    }
    this.schedulePersist();
    return null;
  }

  public async flushTelemetryQueue(): Promise<void> {
    if (this.telemetryWriteQueue.length === 0) return;
    const batch = this.telemetryWriteQueue.splice(0, 100);
    if (this.mongoConnected()) {
      try {
        await LocationPointModel.insertMany(
          batch.map((p) => ({
            vehicleId: p.vehicleId,
            busId: p.vehicleId,
            gpsDeviceId: p.gpsDeviceId,
            imei: p.imei,
            lat: p.lat,
            lng: p.lng,
            speedKmh: p.speedKmh,
            heading: p.heading,
            engineOn: p.engineOn,
            accuracyMeters: p.accuracyMeters,
            signalQuality: p.signalQuality,
            protocol: p.protocol,
            gpsTimestamp: new Date(p.gpsTimestamp),
            timestamp: new Date(p.serverTimestamp),
          })),
          { ordered: false }
        );
      } catch (err) {
        console.error('[HardwareStore] Telemetry batch flush error:', err);
      }
    }
  }

  public getVehicleTelemetryHistory(
    vehicleId: string,
    limit = 100
  ): BufferedTelemetryPoint[] {
    const items = this.telemetryHistory.get(vehicleId) || [];
    return items.slice(-Math.max(1, Math.min(500, limit)));
  }

  public getAllInternalGpsDevices(): InternalGpsDeviceRecord[] {
    return Array.from(this.gpsDevices.values());
  }

  public markGpsWatchdogTransition(
    gpsId: string,
    nextStatus: 'signal_weak' | 'offline',
    reason: string
  ): RegisteredVehicleRecord | null {
    const gps = this.gpsDevices.get(gpsId);
    if (!gps) return null;
    if (gps.connectionStatus === nextStatus) return null;
    gps.connectionStatus = nextStatus;
    gps.lastError = reason;
    gps.updatedAt = Date.now();

    let updatedVehicle: RegisteredVehicleRecord | null = null;
    if (gps.assignedVehicleId) {
      const latest = this.latestPositions.get(gps.assignedVehicleId);
      if (latest) {
        latest.isStaleLastKnown = true;
        if (nextStatus === 'offline') {
          latest.movementStatus = 'offline';
          latest.speedKmh = 0;
        }
      }
      const veh = this.vehicles.get(gps.assignedVehicleId);
      if (veh) {
        veh.hardwareStatus = this.computeVehicleHardwareStatus(veh);
        updatedVehicle = this.enrichVehicle(veh);
      }
    }

    this.recordConnectionEvent({
      entityType: 'gps',
      entityId: gps.imei,
      vehicleId: gps.assignedVehicleId,
      eventType: nextStatus === 'offline' ? 'DISCONNECTED' : 'SIGNAL_WEAK',
      severity: nextStatus === 'offline' ? 'error' : 'warning',
      message: `${gps.imei}: ${reason}`,
    });
    this.schedulePersist();
    return updatedVehicle;
  }

  // ---- Logs & Active Streams ----
  public recordConnectionEvent(
    ev: Omit<ConnectionEventRecord, 'id' | 'timestamp'>
  ): ConnectionEventRecord {
    const full: ConnectionEventRecord = {
      ...ev,
      id: `evt-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: Date.now(),
    };
    this.connectionEvents.unshift(full);
    if (this.connectionEvents.length > 500) {
      this.connectionEvents.length = 500;
    }
    this.schedulePersist();
    if (this.mongoConnected()) {
      void ConnectionEventModel.create(full).catch(() => {});
    }
    return full;
  }

  public listConnectionEvents(
    vehicleId?: string,
    limit = 100
  ): ConnectionEventRecord[] {
    const src = vehicleId
      ? this.connectionEvents.filter((e) => e.vehicleId === vehicleId)
      : this.connectionEvents;
    return src.slice(0, limit);
  }

  public recordHealthLog(
    log: Omit<DeviceHealthLogRecord, 'id' | 'timestamp'>
  ): DeviceHealthLogRecord {
    const full: DeviceHealthLogRecord = {
      ...log,
      id: `hlth-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: Date.now(),
    };
    this.healthLogs.unshift(full);
    if (this.healthLogs.length > 500) this.healthLogs.length = 500;
    this.schedulePersist();
    if (this.mongoConnected()) {
      void DeviceHealthLogModel.create(full).catch(() => {});
    }
    return full;
  }

  public listHealthLogs(limit = 100): DeviceHealthLogRecord[] {
    return this.healthLogs.slice(0, limit);
  }

  public recordCctvAccessLog(
    log: Omit<CctvAccessLogRecord, 'id' | 'timestamp'>
  ): CctvAccessLogRecord {
    const full: CctvAccessLogRecord = {
      ...log,
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: Date.now(),
    };
    this.cctvAccessLogs.unshift(full);
    if (this.cctvAccessLogs.length > 500) this.cctvAccessLogs.length = 500;
    this.schedulePersist();
    if (this.mongoConnected()) {
      void CCTVAccessLogModel.create(full).catch(() => {});
    }
    return full;
  }

  public listCctvAccessLogs(limit = 100): CctvAccessLogRecord[] {
    return this.cctvAccessLogs.slice(0, limit);
  }

  public incrementActiveStream(vehicleId: string, channelNumber: number): void {
    const key = `${vehicleId}:${channelNumber}`;
    this.activeStreamCounter.set(
      key,
      (this.activeStreamCounter.get(key) || 0) + 1
    );
  }

  public decrementActiveStream(vehicleId: string, channelNumber: number): void {
    const key = `${vehicleId}:${channelNumber}`;
    const cur = this.activeStreamCounter.get(key) || 0;
    if (cur <= 1) this.activeStreamCounter.delete(key);
    else this.activeStreamCounter.set(key, cur - 1);
  }

  public getActiveCctvStreamCount(): number {
    let total = 0;
    for (const c of this.activeStreamCounter.values()) total += c;
    return total;
  }

  public getOverviewCounts() {
    const vehicles = this.listVehicles();
    const gpsAll = Array.from(this.gpsDevices.values());
    const mdvrAll = Array.from(this.mdvrDevices.values());

    const onlineBuses = vehicles.filter(
      (v) => v.hardwareStatus === 'online' || v.hardwareStatus === 'partial'
    ).length;
    const activeGpsDevices = gpsAll.filter(
      (g) => g.connectionStatus === 'connected' || g.connectionStatus === 'signal_weak'
    ).length;
    const activeMdvrDevices = mdvrAll.filter(
      (m) => m.connectionStatus === 'connected'
    ).length;
    const hardwareErrors =
      gpsAll.filter((g) => Boolean(g.lastError)).length +
      mdvrAll.filter((m) => Boolean(m.lastError)).length +
      mdvrAll.reduce(
        (sum, m) => sum + m.channels.filter((c) => c.status === 'error').length,
        0
      );

    return {
      totalRegisteredBuses: vehicles.length,
      onlineBuses,
      offlineBuses: Math.max(0, vehicles.length - onlineBuses),
      activeGpsDevices,
      activeMdvrDevices,
      activeCctvStreams: this.getActiveCctvStreamCount(),
      hardwareErrors,
    };
  }
}

export const hardwareRepo = new HardwareRepository();
