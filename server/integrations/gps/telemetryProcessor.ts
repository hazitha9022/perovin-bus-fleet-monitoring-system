import type { Server as SocketIOServer } from 'socket.io';
import type {
  GpsMovementStatus,
  LatestVehiclePosition,
  RegisteredVehicleRecord,
} from '../../../src/types/hardware';
import { hardwareRepo, type HardwareRepository } from '../../db/hardwareStore';
import { verifyDeviceSecret, verifyHmacSignature } from '../../security/crypto';
import type { GpsIngestResult, NormalizedGpsTelemetry } from './types';
import { validateNormalizedTelemetry } from './telemetryValidator';

export interface WatchdogConfig {
  weakSignalMs: number;
  offlineMs: number;
}

export class RealTelemetryProcessor {
  private io: SocketIOServer | null = null;
  private repo: HardwareRepository;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private config: WatchdogConfig;

  constructor(
    repo: HardwareRepository = hardwareRepo,
    config: WatchdogConfig = {
      weakSignalMs: Number(process.env.GPS_WEAK_TIMEOUT_MS) || 45_000,
      offlineMs: Number(process.env.GPS_OFFLINE_TIMEOUT_MS) || 120_000,
    }
  ) {
    this.repo = repo;
    this.config = config;
  }

  public attachSocketServer(io: SocketIOServer): void {
    this.io = io;
  }

  public startWatchdog(intervalMs = 10_000): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      this.runWatchdogCheck();
    }, intervalMs);
    this.watchdogTimer.unref?.();
  }

  public stopWatchdog(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  public runWatchdogCheck(nowMs = Date.now()): RegisteredVehicleRecord[] {
    const transitioned: RegisteredVehicleRecord[] = [];
    for (const gps of this.repo.getAllInternalGpsDevices()) {
      if (!gps.lastSeenAt || !gps.assignedVehicleId) continue;
      if (gps.connectionStatus === 'offline') continue;

      const elapsed = nowMs - gps.lastSeenAt;
      if (elapsed >= this.config.offlineMs) {
        const updated = this.repo.markGpsWatchdogTransition(
          gps.id,
          'offline',
          `No GPS packet received for ${Math.round(elapsed / 1000)}s (last-known position retained).`
        );
        if (updated) {
          transitioned.push(updated);
          this.broadcastRealVehicleUpdate(updated);
        }
      } else if (
        elapsed >= this.config.weakSignalMs &&
        gps.connectionStatus === 'connected'
      ) {
        const updated = this.repo.markGpsWatchdogTransition(
          gps.id,
          'signal_weak',
          `Delayed GPS packet (${Math.round(elapsed / 1000)}s since last update).`
        );
        if (updated) {
          transitioned.push(updated);
          this.broadcastRealVehicleUpdate(updated);
        }
      }
    }
    return transitioned;
  }

  public ingest(
    rawInput: NormalizedGpsTelemetry,
    opts: { requireSecret?: boolean } = { requireSecret: true }
  ): GpsIngestResult {
    const validation = validateNormalizedTelemetry(rawInput);
    if (!validation.valid || !validation.normalized) {
      return {
        accepted: false,
        httpStatus: 400,
        reason: validation.error || 'Malformed GPS payload.',
      };
    }

    const pkt = validation.normalized;
    const gpsDevice = this.repo.getInternalGpsDeviceByImei(pkt.imei);
    if (!gpsDevice) {
      this.repo.recordConnectionEvent({
        entityType: 'gps',
        entityId: pkt.imei,
        vehicleId: null,
        eventType: 'AUTH_REJECTED',
        severity: 'warning',
        message: `Rejected packet from unregistered GPS IMEI ${pkt.imei}.`,
      });
      return {
        accepted: false,
        httpStatus: 403,
        reason: `Unregistered GPS IMEI "${pkt.imei}".`,
      };
    }

    if (opts.requireSecret !== false) {
      const secretOk = pkt.presentedSecret
        ? verifyDeviceSecret(pkt.presentedSecret, gpsDevice.authSecretHash)
        : false;
      const hmacOk =
        !secretOk && pkt.hmacSignatureHex && pkt.rawBodyForHmac
          ? verifyHmacSignature(
              pkt.rawBodyForHmac,
              pkt.hmacSignatureHex,
              pkt.presentedSecret || ''
            )
          : false;
      if (!secretOk && !hmacOk) {
        this.repo.recordConnectionEvent({
          entityType: 'gps',
          entityId: pkt.imei,
          vehicleId: gpsDevice.assignedVehicleId,
          eventType: 'AUTH_REJECTED',
          severity: 'error',
          message: `Device authentication failed for GPS IMEI ${pkt.imei}.`,
        });
        return {
          accepted: false,
          httpStatus: 401,
          reason: 'Invalid or missing GPS device authentication secret.',
        };
      }
    }

    if (!gpsDevice.assignedVehicleId) {
      this.repo.touchUnassignedGpsDevice(gpsDevice.id, {
        fixValid: pkt.fixValid,
        satellites: pkt.satellites,
        accuracyMeters: pkt.accuracyMeters,
        signalQuality: pkt.signalQuality,
        wifiRssiDbm: rawInput.wifiRssiDbm,
        wifiSsid: rawInput.wifiSsid,
        localIp: rawInput.localIp,
      });
      this.broadcastOverviewStatus();
      return {
        accepted: false,
        httpStatus: 409,
        reason: `GPS IMEI "${pkt.imei}" is not assigned to any vehicle.`,
      };
    }

    const vehicleId = gpsDevice.assignedVehicleId;
    const existingVeh = this.repo.getVehicle(vehicleId);
    const prevPos = existingVeh?.latestPosition || null;

    // Retain last-known valid coordinates if GPS receiver temporarily loses satellite lock
    const lat = pkt.fixValid ? pkt.lat : (prevPos?.lat ?? pkt.lat);
    const lng = pkt.fixValid ? pkt.lng : (prevPos?.lng ?? pkt.lng);
    const movementStatus: GpsMovementStatus = !pkt.fixValid
      ? 'no_fix'
      : pkt.speedKmh >= 3
        ? 'moving'
        : pkt.ignitionStatus
          ? 'idle'
          : 'stopped';

    const latestPos: LatestVehiclePosition = {
      vehicleId,
      gpsDeviceId: gpsDevice.id,
      imei: gpsDevice.imei,
      lat,
      lng,
      speedKmh: pkt.speedKmh,
      heading: pkt.heading,
      gpsTimestamp: pkt.gpsTimestamp,
      serverTimestamp: pkt.serverTimestamp,
      signalQuality: pkt.signalQuality,
      satellites: pkt.satellites,
      accuracyMeters: pkt.accuracyMeters,
      ignitionStatus: pkt.ignitionStatus,
      movementStatus,
      fixValid: pkt.fixValid,
      isStaleLastKnown: !pkt.fixValid,
      protocol: pkt.protocol,
      wifiRssiDbm: rawInput.wifiRssiDbm ?? prevPos?.wifiRssiDbm ?? null,
      wifiSsid: rawInput.wifiSsid || gpsDevice.wifiSsid,
      localIp: rawInput.localIp || gpsDevice.localIp,
      odometerKm: pkt.odometerKm,
      batteryVoltage: pkt.batteryVoltage,
    };

    const updatedVehicle = this.repo.saveTelemetryUpdate(vehicleId, gpsDevice, latestPos, {
      vehicleId,
      gpsDeviceId: gpsDevice.id,
      imei: gpsDevice.imei,
      lat,
      lng,
      speedKmh: pkt.speedKmh,
      heading: pkt.heading,
      engineOn: pkt.ignitionStatus,
      accuracyMeters: pkt.accuracyMeters,
      signalQuality: pkt.signalQuality,
      protocol: pkt.protocol,
      gpsTimestamp: pkt.gpsTimestamp,
      serverTimestamp: pkt.serverTimestamp,
    });

    if (updatedVehicle) {
      this.broadcastRealVehicleUpdate(updatedVehicle);
    }

    return {
      accepted: true,
      httpStatus: 200,
      vehicle: updatedVehicle,
    };
  }

  public broadcastRealVehicleUpdate(vehicle: RegisteredVehicleRecord): void {
    if (!this.io) return;
    // Strictly isolate Real Hardware events to `fleet:real` room & explicit event names
    this.io.to('fleet:real').emit('real:gps:update', {
      source: 'REAL_HARDWARE',
      vehicle,
      summary: this.repo.getOverviewCounts(),
      timestamp: Date.now(),
    });
  }

  public broadcastOverviewStatus(): void {
    if (!this.io) return;
    this.io.to('fleet:real').emit('real:hardware:status', {
      source: 'REAL_HARDWARE',
      summary: this.repo.getOverviewCounts(),
      timestamp: Date.now(),
    });
  }
}

export const realTelemetryProcessor = new RealTelemetryProcessor(hardwareRepo);
