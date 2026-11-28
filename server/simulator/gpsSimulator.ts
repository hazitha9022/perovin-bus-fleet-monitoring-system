import type { Server as SocketIOServer } from 'socket.io';
import {
  DEMO_USERS,
  SEED_ALERTS,
  SEED_BUSES,
  SEED_DRIVERS,
  SEED_GEOFENCES,
  SEED_ROUTES,
  SEED_TRIPS,
} from '../../src/data/seedData';
import type {
  Alert,
  Bus,
  Driver,
  GPSIngestPayload,
  Geofence,
  Route,
  Trip,
} from '../../src/types/bustrack';
import {
  interpolateAlongPolyline,
  resolveNearestSriLankaTown,
} from '../../src/utils/geo';

export class LALFleetSimulator {
  public users = structuredClone(DEMO_USERS);
  public buses: Bus[] = structuredClone(SEED_BUSES);
  public drivers: Driver[] = structuredClone(SEED_DRIVERS);
  public routes: Route[] = structuredClone(SEED_ROUTES);
  public geofences: Geofence[] = structuredClone(SEED_GEOFENCES);
  public alerts: Alert[] = structuredClone(SEED_ALERTS);
  public trips: Trip[] = structuredClone(SEED_TRIPS);

  private io: SocketIOServer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tickCount = 0;
  private shouldEmitFn: () => boolean = () => true;

  public setShouldEmitPredicate(fn: () => boolean): void {
    this.shouldEmitFn = fn;
  }

  public attachSocketServer(io: SocketIOServer): void {
    this.io = io;

    io.on('connection', (socket) => {
      if (this.shouldEmitFn()) {
        socket.emit('fleet:snapshot', {
          source: 'DEMO_SIMULATED',
          buses: this.buses,
          routes: this.routes,
          alerts: this.alerts,
        });
      }
    });
  }

  public start(intervalMs = 2000): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (!this.shouldEmitFn()) return;
      this.stepSimulation();
    }, intervalMs);
    this.timer.unref?.();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public stepSimulation(): void {
    this.tickCount += 1;
    const now = Date.now();
    const updates: Partial<Bus>[] = [];

    for (let i = 0; i < this.buses.length; i++) {
      const bus = this.buses[i];
      if (
        bus.status === 'parked' ||
        bus.status === 'offline' ||
        bus.status === 'idle'
      ) {
        continue;
      }

      const route = this.routes.find((r) => r.id === bus.routeId);
      if (!route || route.path.length < 2) continue;

      bus.prevLat = bus.lat;
      bus.prevLng = bus.lng;
      bus.prevProgressAlongRoute = bus.progressAlongRoute;

      const isExpressway = route.id === 'route-ex01';
      const wave = Math.sin(this.tickCount * 0.35 + i) * 5;
      const baseSpeed = isExpressway ? 84 : 56;
      const rawSpeed = Math.max(30, Math.round(baseSpeed + wave));

      if (i % 9 === 2 && this.tickCount % 6 === 0) {
        bus.speedKmh = bus.speedLimitKmh + 14;
        bus.status = 'overspeeding';
      } else if (rawSpeed > bus.speedLimitKmh) {
        bus.speedKmh = rawSpeed;
        bus.status = 'overspeeding';
      } else {
        bus.speedKmh = rawSpeed;
        bus.status = 'moving';
      }

      if (bus.speedKmh > bus.maxSpeedTodayKmh) {
        bus.maxSpeedTodayKmh = bus.speedKmh;
      }

      // Advance smoothly along the exact road polyline
      const stepKm = (bus.speedKmh / 3600) * 2.0 * 4.0;
      const progressStep = stepKm / Math.max(40, route.distanceKm);

      let nextProg = bus.progressAlongRoute + progressStep * bus.direction;
      if (nextProg >= 0.99) {
        nextProg = 0.99;
        bus.direction = -1;
        bus.startTown = route.endTown;
        bus.endTown = route.startTown;
      } else if (nextProg <= 0.01) {
        nextProg = 0.01;
        bus.direction = 1;
        bus.startTown = route.startTown;
        bus.endTown = route.endTown;
      }
      bus.progressAlongRoute = nextProg;

      const pos = interpolateAlongPolyline(
        route.path,
        bus.progressAlongRoute,
        bus.direction
      );

      bus.lat = pos.lat;
      bus.lng = pos.lng;
      bus.heading = Math.round(pos.heading);
      bus.distanceTodayKm = Number(
        (bus.distanceTodayKm + stepKm * 0.14).toFixed(1)
      );

      const townMeta = resolveNearestSriLankaTown(bus.lat, bus.lng);
      bus.currentTown = townMeta.name;
      bus.province = townMeta.province;
      bus.district = townMeta.district;
      bus.lastUpdated = now;

      updates.push({
        id: bus.id,
        lat: bus.lat,
        lng: bus.lng,
        prevLat: bus.prevLat,
        prevLng: bus.prevLng,
        progressAlongRoute: bus.progressAlongRoute,
        prevProgressAlongRoute: bus.prevProgressAlongRoute,
        direction: bus.direction,
        startTown: bus.startTown,
        endTown: bus.endTown,
        speedKmh: bus.speedKmh,
        maxSpeedTodayKmh: bus.maxSpeedTodayKmh,
        heading: bus.heading,
        status: bus.status,
        currentTown: bus.currentTown,
        province: bus.province,
        district: bus.district,
        distanceTodayKm: bus.distanceTodayKm,
        lastUpdated: bus.lastUpdated,
      });
    }

    if (updates.length > 0 && this.io && this.shouldEmitFn()) {
      this.io.to('fleet:demo').emit('bus:location', {
        source: 'DEMO_SIMULATED',
        timestamp: now,
        updates,
      });
    }
  }

  public ingestTrackerPacket(packet: GPSIngestPayload) {
    const bus = this.buses.find((b) => b.imei === packet.imei);
    if (!bus) return { bus: null, alert: null };

    bus.prevLat = bus.lat;
    bus.prevLng = bus.lng;
    bus.lat = packet.lat;
    bus.lng = packet.lng;
    bus.speedKmh = Math.round(packet.speed);
    bus.heading = Math.round(packet.heading);
    bus.engineOn = Boolean(packet.ignition);
    bus.lastUpdated = packet.timestamp
      ? new Date(packet.timestamp).getTime()
      : Date.now();

    const townMeta = resolveNearestSriLankaTown(bus.lat, bus.lng);
    bus.currentTown = townMeta.name;
    bus.province = townMeta.province;
    bus.district = townMeta.district;

    let alert: Alert | null = null;

    if (!bus.engineOn && bus.speedKmh === 0) {
      bus.status = 'parked';
    } else if (bus.engineOn && bus.speedKmh === 0) {
      bus.status = 'idle';
    } else if (bus.speedKmh > bus.speedLimitKmh) {
      bus.status = 'overspeeding';
      alert = {
        id: `alt-ingest-${Date.now()}`,
        type: 'overspeed',
        severity: 'critical',
        busId: bus.id,
        numberPlate: bus.numberPlate,
        title: `${bus.numberPlate} Overspeeding (${bus.speedKmh} km/h)`,
        message: `Tracker IMEI ${bus.imei} reported ${bus.speedKmh} km/h near ${bus.currentTown}.`,
        town: bus.currentTown,
        timestamp: new Date().toISOString(),
        acknowledged: false,
        lat: bus.lat,
        lng: bus.lng,
      };
      this.alerts.unshift(alert);
      this.io?.emit('alert:new', alert);
    } else {
      bus.status = 'moving';
    }

    this.io?.emit('bus:status', bus);
    return { bus, alert };
  }
}

export const fleetSimulator = new LALFleetSimulator();
