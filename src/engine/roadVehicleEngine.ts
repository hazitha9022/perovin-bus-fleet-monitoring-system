import type { Bus, Route, VehicleTrackingMode } from '../types/bustrack';
import type { RegisteredVehicleRecord } from '../types/hardware';
import {
  calculateDistanceKm,
  formatEtaFromMinutes,
  getPolylineCurvatureDeg,
  getPolylineMetrics,
  interpolateAlongPolyline,
  lerp,
  lerpAngle,
  snapLatLngToPolyline,
} from '../utils/geo';

export interface RoadKinematicsState {
  busId: string;
  routeId: string;
  mode: VehicleTrackingMode;
  dataSource: 'demo' | 'real_hardware';
  status: Bus['status'];
  engineOn: boolean;
  progress: number;
  targetProgress: number;
  direction: 1 | -1;
  lat: number;
  lng: number;
  headingDeg: number;
  speedKmh: number;
  targetSpeedKmh: number;
  cruiseSpeedKmh: number;
  totalRouteKm: number;
  travelledKm: number;
  remainingKm: number;
  etaMinutes: number;
  estimatedArrivalTime: string;
  isStoppedAtStation: boolean;
  stopTimerSec: number;
  nextStationMilestone: number;
  lastGpsPacketMs: number;
  wheelPhase: number;

  // Explicit separation between raw hardware GPS measurements and smooth visual display
  rawGpsLat?: number;
  rawGpsLng?: number;
  rawGpsSpeedKmh?: number;
  rawGpsHeadingDeg?: number;
  targetVisualLat?: number;
  targetVisualLng?: number;
  targetVisualHeadingDeg?: number;
  gpsTimestamp?: number;
  serverTimestamp?: number;
  accuracyMeters?: number | null;
  signalQuality?: string;
  isStaleLastKnown?: boolean;
  distanceOffRouteMeters?: number;

  // Adaptive constant-velocity segment glide for real GPS streams
  animFromLat?: number;
  animFromLng?: number;
  animToLat?: number;
  animToLng?: number;
  animStartMs?: number;
  animDurationMs?: number;
  smoothedPacketIntervalMs?: number;
  lastRealPacketArrivalMs?: number;
  coastOvershootMeters?: number;
}

class RoadVehicleEngine {
  private states = new Map<string, RoadKinematicsState>();
  private routesById = new Map<string, Route>();

  public syncRoutes(routes: Route[]) {
    for (const r of routes) {
      this.routesById.set(r.id, r);
    }
  }

  public initFromBuses(buses: Bus[], routes: Route[]) {
    this.syncRoutes(routes);
    const activeIds = new Set<string>();

    for (const bus of buses) {
      activeIds.add(bus.id);
      const route = this.routesById.get(bus.routeId);
      const totalRouteKm = route
        ? Number(getPolylineMetrics(route.path).totalDist.toFixed(1)) ||
          route.distanceKm
        : 115;

      const existing = this.states.get(bus.id);
      if (existing) {
        existing.status = bus.status;
        existing.engineOn = bus.engineOn;
        if (
          bus.trackingMode === 'live_gps' &&
          bus.lat &&
          bus.lng &&
          existing.dataSource === 'real_hardware' &&
          bus.lastUpdated > (existing.serverTimestamp ?? 0)
        ) {
          this.updateRealStateTargets(
            existing,
            bus.lat,
            bus.lng,
            bus.heading,
            bus.speedKmh,
            bus.gpsTimestamp ?? bus.lastUpdated,
            bus.status === 'offline',
            bus.accuracyMeters,
            bus.signalQuality,
            bus.lastUpdated
          );
        } else if (existing.routeId !== bus.routeId && existing.dataSource === 'demo') {
          this.assignBusRoute(bus.id, bus.routeId, bus.progressAlongRoute);
        }
        continue;
      }

      // Real Hardware mode: honor genuine telemetry coordinates & heading (never simulate fake coordinates)
      if (bus.id.startsWith('veh-') || bus.trackingMode === 'live_gps') {
        const isMoving = bus.status === 'moving' || bus.status === 'overspeeding';
        this.states.set(bus.id, {
          busId: bus.id,
          routeId: bus.routeId,
          mode: 'live_gps',
          dataSource: 'real_hardware',
          status: bus.status,
          engineOn: bus.engineOn,
          progress: bus.progressAlongRoute || 0,
          targetProgress: bus.progressAlongRoute || 0,
          direction: 1,
          lat: bus.lat,
          lng: bus.lng,
          headingDeg: bus.heading || 0,
          speedKmh: bus.speedKmh || 0,
          targetSpeedKmh: bus.speedKmh || 0,
          cruiseSpeedKmh: isMoving ? Math.max(40, bus.speedKmh) : 0,
          totalRouteKm,
          travelledKm: bus.distanceTodayKm || 0,
          remainingKm: totalRouteKm,
          etaMinutes: 0,
          estimatedArrivalTime: bus.estimatedArrivalTime || 'Live GPS',
          isStoppedAtStation: bus.status === 'idle',
          stopTimerSec: 0,
          nextStationMilestone: 1,
          lastGpsPacketMs: bus.lastUpdated || Date.now(),
          wheelPhase: 0,
          rawGpsLat: bus.lat,
          rawGpsLng: bus.lng,
          rawGpsSpeedKmh: bus.speedKmh,
          rawGpsHeadingDeg: bus.heading,
          targetVisualLat: bus.lat,
          targetVisualLng: bus.lng,
          targetVisualHeadingDeg: bus.heading,
          gpsTimestamp: bus.lastUpdated,
          serverTimestamp: bus.lastUpdated,
          isStaleLastKnown: bus.status === 'offline',
        });
        continue;
      }

      const cruiseSpeed =
        route?.id === 'route-ex01'
          ? 86
          : route?.id === 'route-47'
            ? 46
            : bus.speedKmh > 20
              ? bus.speedKmh
              : 58;

      const prog = Math.max(0.01, Math.min(0.99, bus.progressAlongRoute));
      const pos = route
        ? interpolateAlongPolyline(route.path, prog, bus.direction)
        : { lat: bus.lat, lng: bus.lng, heading: bus.heading, segmentIndex: 0 };

      const travelled =
        bus.direction === 1
          ? prog * totalRouteKm
          : (1 - prog) * totalRouteKm;
      const remaining = Math.max(0, totalRouteKm - travelled);
      const etaMins =
        cruiseSpeed > 5 ? Math.round((remaining / cruiseSpeed) * 60) : 0;

      const nextMilestone = this.computeNextMilestone(prog, bus.direction);

      this.states.set(bus.id, {
        busId: bus.id,
        routeId: bus.routeId,
        mode: bus.trackingMode || 'simulation',
        dataSource: 'demo',
        status: bus.status,
        engineOn: bus.engineOn,
        progress: prog,
        targetProgress: prog,
        direction: bus.direction,
        lat: pos.lat,
        lng: pos.lng,
        headingDeg: pos.heading,
        speedKmh: bus.status === 'moving' ? bus.speedKmh : 0,
        targetSpeedKmh: cruiseSpeed,
        cruiseSpeedKmh: cruiseSpeed,
        totalRouteKm,
        travelledKm: Number(travelled.toFixed(1)),
        remainingKm: Number(remaining.toFixed(1)),
        etaMinutes: etaMins,
        estimatedArrivalTime: formatEtaFromMinutes(etaMins),
        isStoppedAtStation: bus.status === 'idle',
        stopTimerSec: 0,
        nextStationMilestone: nextMilestone,
        lastGpsPacketMs: Date.now(),
        wheelPhase: 0,
      });
    }

    // Remove deleted buses to prevent memory growth
    for (const id of Array.from(this.states.keys())) {
      if (!activeIds.has(id)) {
        this.states.delete(id);
      }
    }
  }

  private computeNextMilestone(progress: number, direction: 1 | -1): number {
    const stations = [0.22, 0.48, 0.74, 0.96];
    if (direction === 1) {
      return stations.find((s) => s > progress + 0.03) ?? 0.98;
    }
    const rev = [0.78, 0.52, 0.26, 0.04];
    return rev.find((s) => s < progress - 0.03) ?? 0.02;
  }

  public getKinematics(busId: string): RoadKinematicsState | undefined {
    return this.states.get(busId);
  }

  public setBusMode(busId: string, mode: VehicleTrackingMode) {
    const st = this.states.get(busId);
    if (!st) return;
    st.mode = mode;
    st.targetProgress = st.progress;
    st.stopTimerSec = 0;
    st.isStoppedAtStation = false;
  }

  /**
   * Mode B — Real-Time Live GPS Road-Snapping:
   * Maps incoming (lat, lng) coordinates directly onto the ordered road polyline
   * and updates target progress for smooth interpolation without straight-line cuts.
   */
  public ingestLiveGpsForBus(
    busId: string,
    rawLat: number,
    rawLng: number,
    reportedSpeedKmh?: number,
    _reportedHeading?: number
  ) {
    const st = this.states.get(busId);
    if (!st) return null;
    const route = this.routesById.get(st.routeId);
    if (!route || route.path.length < 2) return null;

    const snapped = snapLatLngToPolyline(
      rawLat,
      rawLng,
      route.path,
      st.direction,
      st.progress
    );

    if (snapped.progress > st.progress + 0.002) {
      st.direction = 1;
    } else if (snapped.progress < st.progress - 0.002) {
      st.direction = -1;
    }

    st.targetProgress = snapped.progress;
    st.lastGpsPacketMs = Date.now();
    if (typeof reportedSpeedKmh === 'number') {
      st.targetSpeedKmh = Math.max(0, Math.min(110, reportedSpeedKmh));
    }
    return snapped;
  }

  /**
   * Simulates receiving a realistic real-world GPS telemetry fix near the bus's forward road
   * (with slight +/-8m GPS jitter) so Mode B Live GPS road-snapping can be demonstrated cleanly.
   */
  public triggerSampleLiveGpsFix(busId: string) {
    const st = this.states.get(busId);
    if (!st) return null;
    const route = this.routesById.get(st.routeId);
    if (!route || route.path.length < 2) return null;

    const advanceP = Math.min(0.035, 1.8 / Math.max(15, st.totalRouteKm));
    let nextP = st.targetProgress + advanceP * st.direction;
    if (nextP > 0.98) nextP = 0.98;
    if (nextP < 0.02) nextP = 0.02;

    const roadPt = interpolateAlongPolyline(route.path, nextP, st.direction);
    // Add ~6m raw GPS receiver noise to demonstrate exact polyline road-snapping
    const noisyLat = roadPt.lat + (Math.random() - 0.5) * 0.00012;
    const noisyLng = roadPt.lng + (Math.random() - 0.5) * 0.00012;
    return this.ingestLiveGpsForBus(busId, noisyLat, noisyLng, 58, roadPt.heading);
  }

  /**
   * Dynamically assigns a new road route (Starting Point -> Destination) without reloading 3D assets.
   */
  public assignBusRoute(busId: string, routeId: string, startProgress = 0.04) {
    const st = this.states.get(busId);
    const route = this.routesById.get(routeId);
    if (!st || !route || route.path.length < 2) return;

    const totalRouteKm =
      Number(getPolylineMetrics(route.path).totalDist.toFixed(1)) ||
      route.distanceKm;
    const prog = Math.max(0.01, Math.min(0.99, startProgress));
    const pos = interpolateAlongPolyline(route.path, prog, 1);

    st.routeId = routeId;
    st.direction = 1;
    st.progress = prog;
    st.targetProgress = prog;
    st.lat = pos.lat;
    st.lng = pos.lng;
    st.headingDeg = pos.heading;
    st.totalRouteKm = totalRouteKm;
    st.travelledKm = Number((prog * totalRouteKm).toFixed(1));
    st.remainingKm = Number(((1 - prog) * totalRouteKm).toFixed(1));
    st.cruiseSpeedKmh =
      route.id === 'route-ex01' ? 86 : route.id === 'route-47' ? 46 : 60;
    st.speedKmh = 12; // Smooth start acceleration from origin!
    st.stopTimerSec = 0;
    st.isStoppedAtStation = false;
    st.nextStationMilestone = this.computeNextMilestone(prog, 1);
  }

  private updateRealStateTargets(
    st: RoadKinematicsState,
    rawLat: number,
    rawLng: number,
    reportedHeadingDeg: number,
    reportedSpeedKmh: number,
    gpsTs?: number,
    isStaleLastKnown?: boolean,
    accuracyMeters?: number | null,
    signalQuality?: string,
    serverTs?: number
  ) {
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng) || (rawLat === 0 && rawLng === 0)) {
      return;
    }

    const arrivalNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (st.lastRealPacketArrivalMs !== undefined) {
      const deltaMs = arrivalNow - st.lastRealPacketArrivalMs;
      if (deltaMs >= 400 && deltaMs <= 12000) {
        st.smoothedPacketIntervalMs = lerp(
          st.smoothedPacketIntervalMs ?? 3000,
          deltaMs,
          0.35
        );
      }
    }
    st.lastRealPacketArrivalMs = arrivalNow;

    st.rawGpsLat = rawLat;
    st.rawGpsLng = rawLng;
    st.rawGpsSpeedKmh = reportedSpeedKmh;
    st.rawGpsHeadingDeg = reportedHeadingDeg;
    st.targetSpeedKmh = Math.max(0, reportedSpeedKmh);
    st.gpsTimestamp = gpsTs ?? Date.now();
    st.serverTimestamp = serverTs ?? Date.now();
    st.lastGpsPacketMs = Date.now();
    st.isStaleLastKnown = Boolean(isStaleLastKnown);
    if (accuracyMeters !== undefined) st.accuracyMeters = accuracyMeters;
    if (signalQuality) st.signalQuality = signalQuality;

    let targetLat = rawLat;
    let targetLng = rawLng;
    let targetHeading = reportedHeadingDeg;

    // Gentle lane alignment ONLY when raw GPS sits near the assigned road corridor (<= 42m),
    // otherwise preserve exact raw GPS coordinate so detours/depots are shown accurately.
    const route = this.routesById.get(st.routeId);
    if (route && route.path.length >= 2) {
      const snapped = snapLatLngToPolyline(
        rawLat,
        rawLng,
        route.path,
        st.direction,
        st.progress
      );
      st.distanceOffRouteMeters = snapped.distanceOffRoadMeters;
      if (snapped.distanceOffRoadMeters <= 42 && reportedSpeedKmh >= 4) {
        targetLat = lerp(rawLat, snapped.lat, 0.72);
        targetLng = lerp(rawLng, snapped.lng, 0.72);
        st.targetProgress = snapped.progress;
        targetHeading =
          Number.isFinite(reportedHeadingDeg) && reportedSpeedKmh >= 3
            ? reportedHeadingDeg
            : snapped.heading;
      }
    }

    st.targetVisualLat = targetLat;
    st.targetVisualLng = targetLng;
    st.targetVisualHeadingDeg = targetHeading;

    const jumpKm = calculateDistanceKm(st.lat, st.lng, targetLat, targetLng);
    const jumpMeters = jumpKm * 1000;

    // Suppress tiny GPS noise when parked/stationary so the coach doesn't wobble
    if (reportedSpeedKmh < 3 && jumpMeters < 2.5 && st.lat !== 0) {
      st.animFromLat = st.lat;
      st.animFromLng = st.lng;
      st.animToLat = st.lat;
      st.animToLng = st.lng;
      st.animStartMs = arrivalNow;
      st.animDurationMs = 0;
      st.coastOvershootMeters = 0;
      return;
    }

    // Long GPS tunnel recovery or initial lock: snap cleanly without streaking across the map
    if (jumpKm > 0.8 || st.lat === 0 || st.lng === 0) {
      st.lat = targetLat;
      st.lng = targetLng;
      st.animFromLat = targetLat;
      st.animFromLng = targetLng;
      st.animToLat = targetLat;
      st.animToLng = targetLng;
      st.animStartMs = arrivalNow;
      st.animDurationMs = 0;
      st.coastOvershootMeters = 0;
      return;
    }

    const baseInterval = st.smoothedPacketIntervalMs ?? 3000;
    st.animFromLat = st.lat;
    st.animFromLng = st.lng;
    st.animToLat = targetLat;
    st.animToLng = targetLng;
    st.animStartMs = arrivalNow;
    st.animDurationMs =
      reportedSpeedKmh < 3
        ? 950
        : Math.max(950, Math.min(7000, baseInterval * 1.08));
    st.coastOvershootMeters = 0;
  }

  public ingestRealVehicleUpdate(vehicle: RegisteredVehicleRecord) {
    const pos = vehicle.latestPosition;
    if (!pos) return;
    let st = this.states.get(vehicle.id);
    if (!st) {
      const mappedStatus: Bus['status'] =
        pos.movementStatus === 'moving'
          ? 'moving'
          : pos.movementStatus === 'idle'
            ? 'idle'
            : pos.movementStatus === 'stopped'
              ? 'parked'
              : 'offline';
      st = {
        busId: vehicle.id,
        routeId: vehicle.routeId,
        mode: 'live_gps',
        dataSource: 'real_hardware',
        status: mappedStatus,
        engineOn: pos.ignitionStatus,
        progress: 0,
        targetProgress: 0,
        direction: 1,
        lat: pos.lat,
        lng: pos.lng,
        headingDeg: pos.heading,
        speedKmh: pos.speedKmh,
        targetSpeedKmh: pos.speedKmh,
        cruiseSpeedKmh: pos.speedKmh,
        totalRouteKm: 115,
        travelledKm: 0,
        remainingKm: 115,
        etaMinutes: 0,
        estimatedArrivalTime: 'Live GPS',
        isStoppedAtStation: !pos.ignitionStatus || pos.speedKmh < 3,
        stopTimerSec: 0,
        nextStationMilestone: 1,
        lastGpsPacketMs: pos.serverTimestamp,
        wheelPhase: 0,
      };
      this.states.set(vehicle.id, st);
    }

    st.dataSource = 'real_hardware';
    st.status =
      pos.isStaleLastKnown || pos.movementStatus === 'offline'
        ? 'offline'
        : pos.movementStatus === 'moving'
          ? 'moving'
          : pos.movementStatus === 'idle'
            ? 'idle'
            : 'parked';
    st.engineOn = pos.ignitionStatus;
    this.updateRealStateTargets(
      st,
      pos.lat,
      pos.lng,
      pos.heading,
      pos.speedKmh,
      pos.gpsTimestamp,
      pos.isStaleLastKnown,
      pos.accuracyMeters,
      pos.signalQuality,
      pos.serverTimestamp
    );
  }

  /**
   * Advances vehicle physics along actual ordered Sri Lankan road geometry using delta time (`dtSeconds`).
   */
  public step(dtSeconds: number, mapZoom: number) {
    const dt = Math.max(0.001, Math.min(0.05, dtSeconds));
    // Smooth speed multiplier calibrated so island view glides gently while zoomed-in street view drives clearly through turns
    const timeWarp = mapZoom >= 14 ? 3.8 : mapZoom >= 11 ? 7.5 : 14;

    for (const st of this.states.values()) {
      // REAL HARDWARE MODE KINEMATICS: Continuous constant-velocity glide between real GPS updates
      if (st.dataSource === 'real_hardware') {
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (
          st.animStartMs !== undefined &&
          st.animDurationMs &&
          st.animDurationMs > 0 &&
          typeof st.animFromLat === 'number' &&
          typeof st.animFromLng === 'number' &&
          typeof st.animToLat === 'number' &&
          typeof st.animToLng === 'number'
        ) {
          const elapsed = Math.max(0, nowMs - st.animStartMs);
          const rawT = elapsed / st.animDurationMs;
          if (rawT <= 1) {
            // Constant velocity while moving so there is no burst-then-stop between packets;
            // ease out smoothly only when slowing to a stop.
            const t = st.targetSpeedKmh < 3 ? 1 - (1 - rawT) * (1 - rawT) : rawT;
            st.lat = lerp(st.animFromLat, st.animToLat, t);
            st.lng = lerp(st.animFromLng, st.animToLng, t);
          } else {
            if ((st.coastOvershootMeters ?? 0) === 0) {
              st.lat = st.animToLat;
              st.lng = st.animToLng;
            }
            // Gently coast forward up to 1.5s / 30m if moving & next cellular packet is slightly delayed
            const overshootSec = (elapsed - st.animDurationMs) / 1000;
            const coasted = st.coastOvershootMeters ?? 0;
            if (!st.isStaleLastKnown && st.targetSpeedKmh >= 6 && overshootSec < 1.5 && coasted < 30) {
              const decay = Math.max(0, 1 - overshootSec / 1.5);
              const stepMeters = Math.min(30 - coasted, (st.targetSpeedKmh / 3.6) * dt * decay);
              const rad = (st.headingDeg * Math.PI) / 180;
              const cosLat = Math.max(0.2, Math.cos((st.lat * Math.PI) / 180));
              st.lat += (stepMeters * Math.cos(rad)) / 111320;
              st.lng += (stepMeters * Math.sin(rad)) / (111320 * cosLat);
              st.coastOvershootMeters = coasted + stepMeters;
            }
          }
        } else if (
          typeof st.targetVisualLat === 'number' &&
          typeof st.targetVisualLng === 'number' &&
          st.targetVisualLat !== 0
        ) {
          const jumpKm = calculateDistanceKm(
            st.lat,
            st.lng,
            st.targetVisualLat,
            st.targetVisualLng
          );
          if (jumpKm > 0.8) {
            st.lat = st.targetVisualLat;
            st.lng = st.targetVisualLng;
          } else {
            const posAlpha = 1 - Math.exp(-3.4 * dt);
            st.lat = lerp(st.lat, st.targetVisualLat, posAlpha);
            st.lng = lerp(st.lng, st.targetVisualLng, posAlpha);
          }
        }
        if (typeof st.targetVisualHeadingDeg === 'number') {
          const headAlpha =
            st.targetSpeedKmh > 2
              ? 1 - Math.exp(-5.0 * dt)
              : 1 - Math.exp(-1.5 * dt);
          st.headingDeg = lerpAngle(
            st.headingDeg,
            st.targetVisualHeadingDeg,
            headAlpha
          );
        }
        const targetSpd = st.isStaleLastKnown ? 0 : st.targetSpeedKmh;
        st.speedKmh = lerp(st.speedKmh, targetSpd, 1 - Math.exp(-4.0 * dt));
        if (st.speedKmh < 0.4) st.speedKmh = 0;
        st.wheelPhase += (st.speedKmh / 3.6) * dt;
        continue;
      }

      const route = this.routesById.get(st.routeId);
      if (!route || route.path.length < 2) continue;

      if (st.status === 'offline' || st.status === 'parked' || !st.engineOn) {
        st.speedKmh = Math.max(0, st.speedKmh - 25 * dt);
        continue;
      }

      if (st.status === 'idle') {
        st.speedKmh = Math.max(0, st.speedKmh - 20 * dt);
        continue;
      }

      // Compute road curvature ahead to simulate natural slowing around sharp turns & intersections
      const aheadCurveDeg = getPolylineCurvatureDeg(
        route.path,
        st.progress,
        st.direction
      );

      if (st.mode === 'live_gps') {
        // Mode B: Smoothly follow snapped GPS target along the ordered road polyline
        const diffP = st.targetProgress - st.progress;
        const absDiffKm = Math.abs(diffP) * st.totalRouteKm;

        if (absDiffKm > 0.004) {
          const desiredSpeed = Math.min(
            90,
            Math.max(24, st.targetSpeedKmh || st.cruiseSpeedKmh)
          );
          const accel = st.speedKmh < desiredSpeed ? 14 : -20;
          st.speedKmh = Math.max(
            0,
            Math.min(desiredSpeed, st.speedKmh + accel * dt)
          );

          const stepP =
            ((st.speedKmh / 3600) * dt * timeWarp) /
            Math.max(5, st.totalRouteKm);
          if (Math.abs(diffP) <= stepP) {
            st.progress = st.targetProgress;
          } else {
            st.progress += Math.sign(diffP) * stepP;
          }
        } else {
          // Smoothly decelerate to idle while waiting for next live GPS packet
          st.speedKmh = Math.max(0, st.speedKmh - 18 * dt);
        }
      } else {
        // Mode A: Full Physics Simulation Mode along Starting Point -> Destination road polyline
        if (st.stopTimerSec > 0) {
          st.stopTimerSec = Math.max(0, st.stopTimerSec - dt);
          st.speedKmh = Math.max(0, st.speedKmh - 22 * dt);
          st.isStoppedAtStation = true;
          if (st.stopTimerSec === 0) {
            st.isStoppedAtStation = false;
            st.nextStationMilestone = this.computeNextMilestone(
              st.progress,
              st.direction
            );
          }
        } else {
          const distToMilestone = Math.abs(
            st.nextStationMilestone - st.progress
          );
          const approachingStop = distToMilestone < 0.012;

          let curveSpeedCap = st.cruiseSpeedKmh;
          if (aheadCurveDeg > 45) {
            curveSpeedCap = Math.max(22, st.cruiseSpeedKmh * 0.42);
          } else if (aheadCurveDeg > 20) {
            curveSpeedCap = Math.max(32, st.cruiseSpeedKmh * 0.65);
          }

          if (approachingStop) {
            curveSpeedCap = Math.min(curveSpeedCap, 14);
          }

          st.targetSpeedKmh = curveSpeedCap;

          // Smooth acceleration & braking kinematics
          if (st.speedKmh < st.targetSpeedKmh) {
            st.speedKmh = Math.min(st.targetSpeedKmh, st.speedKmh + 12 * dt);
          } else if (st.speedKmh > st.targetSpeedKmh) {
            st.speedKmh = Math.max(st.targetSpeedKmh, st.speedKmh - 20 * dt);
          }

          const stepKm = (st.speedKmh / 3600) * dt * timeWarp;
          const stepP = stepKm / Math.max(5, st.totalRouteKm);
          st.progress += stepP * st.direction;

          // Check intermediate station dwell or terminus turnaround
          const reachedMilestone =
            st.direction === 1
              ? st.progress >= st.nextStationMilestone
              : st.progress <= st.nextStationMilestone;

          if (reachedMilestone) {
            st.stopTimerSec = 2.8;
            st.isStoppedAtStation = true;
          }

          if (st.progress >= 0.99) {
            st.progress = 0.99;
            st.direction = -1;
            st.stopTimerSec = 3.2;
            st.nextStationMilestone = this.computeNextMilestone(0.99, -1);
          } else if (st.progress <= 0.01) {
            st.progress = 0.01;
            st.direction = 1;
            st.stopTimerSec = 3.2;
            st.nextStationMilestone = this.computeNextMilestone(0.01, 1);
          }
        }
      }

      // Evaluate exact road position & smooth tangent heading
      const roadPos = interpolateAlongPolyline(
        route.path,
        st.progress,
        st.direction
      );
      st.lat = roadPos.lat;
      st.lng = roadPos.lng;

      // Damped steering rotation so the 12m coach turns naturally around intersections & hairpins
      const turnAlpha =
        st.speedKmh > 1 ? 1 - Math.exp(-8.5 * dt) : 1 - Math.exp(-3 * dt);
      st.headingDeg = lerpAngle(st.headingDeg, roadPos.heading, turnAlpha);

      const travelled =
        st.direction === 1
          ? st.progress * st.totalRouteKm
          : (1 - st.progress) * st.totalRouteKm;
      st.travelledKm = Number(travelled.toFixed(1));
      st.remainingKm = Number(Math.max(0, st.totalRouteKm - travelled).toFixed(1));

      const etaSpeed = Math.max(st.cruiseSpeedKmh * 0.72, st.speedKmh);
      st.etaMinutes = Math.max(
        1,
        Math.round((st.remainingKm / Math.max(20, etaSpeed)) * 60)
      );
      st.estimatedArrivalTime = formatEtaFromMinutes(st.etaMinutes);
      st.wheelPhase += (st.speedKmh / 3.6) * dt;
    }
  }

  public getStoreSyncSnapshot(): Map<string, RoadKinematicsState> {
    return this.states;
  }
}

export const roadVehicleEngine = new RoadVehicleEngine();
