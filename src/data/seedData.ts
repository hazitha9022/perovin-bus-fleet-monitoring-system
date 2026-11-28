import sriLankaRoutesJson from './sriLankaRoutes.json';
import type {
  Alert,
  AuthUser,
  Bus,
  BusStatus,
  CityWeather,
  DispatchMessage,
  Driver,
  Geofence,
  Route,
  ServiceStatus,
  Trip,
} from '../types/bustrack';
import {
  interpolateAlongPolyline,
  resolveNearestSriLankaTown,
} from '../utils/geo';

export const LAL_COMPANY = {
  id: 'lanka-ashok-leyland',
  name: 'Lanka Ashok Leyland',
  shortName: 'LAL',
  tagline: 'Sri Lanka Fleet Monitoring',
  brandColor: '#e11d48',
  routeColor: '#2563eb',
};

export const DEMO_USERS: AuthUser[] = [
  {
    id: 'usr-lal-admin',
    name: 'Roshan Senanayake (Fleet Director)',
    email: 'fleet@ashokleyland.lk',
    phone: '+94 77 275 0230',
    role: 'fleet_admin',
    avatarInitials: 'RS',
  },
  {
    id: 'usr-lal-viewer',
    name: 'Chathura Fernando (Control Room)',
    email: 'viewer@ashokleyland.lk',
    phone: '+94 76 310 9900',
    role: 'fleet_viewer',
    avatarInitials: 'CF',
  },
];

const rawRoutes = sriLankaRoutesJson as Omit<Route, 'avgKmPerLiter'>[];

export const SEED_ROUTES: Route[] = rawRoutes.map((r, idx) => ({
  ...r,
  avgKmPerLiter:
    r.id === 'route-ex01'
      ? 4.6
      : r.id === 'route-47'
        ? 3.4
        : r.id === 'route-01'
          ? 3.8
          : Number((4.0 + (idx % 3) * 0.2).toFixed(1)),
}));

const LAL_MODELS = [
  'LAL Viking 54-Seater',
  'LAL Eagle Intercity AC',
  'LAL Viking 54-Seater',
  'LAL Eagle Intercity AC',
  'LAL Lynx Smart 42-Seater',
  'LAL Oyster Highway Luxury',
];

const LAL_PLATES = [
  'WP ND-3302',
  'NB-4521',
  'NC-8814',
  'CP ND-1042',
  'SP NE-2290',
  'NP NA-7741',
  'NW NB-6120',
  'NC ND-5508',
  'WP ND-7418',
  'NB-8105',
  'WP NA-5129',
  'NW ND-2940',
  'NP NB-1184',
  'NC NE-7320',
  'WP ND-9921',
  'EP NB-4410',
  'SP ND-6311',
  'CP NE-4092',
];

const DRIVER_NAMES = [
  'Sunil Shantha',
  'Chaminda Kumara',
  'Roshan Mendis',
  'Pradeep Ekanayake',
  'Nuwan Pushpakumara',
  'Ajith Wickramasinghe',
  'K. Thangarajah',
  'M. Sivakumar',
  'Lalith Dissanayake',
  'Sampath Rajapaksa',
  'Upul Chandana',
  'Gayan Tharanga',
  'Ranjith Premalal',
  'Dinesh Priyantha',
  'V. Balakrishnan',
  'Mahesh Bandara',
  'Sanjeewa Perera',
  'Indika Herath',
];

const WORKSHOPS = [
  'LAL Homagama Main Workshop',
  'LAL Kandy Kundasale Service Hub',
  'LAL Matara Southern Workshop',
  'LAL Anuradhapura Regional Center',
  'LAL Kurunegala Service Depot',
];

/**
 * Computes weekly driver safety score (0-100) from overspeeds, hill-country harsh braking, and excessive idling.
 */
export function computeSafetyScore(
  overspeeds: number,
  harshBraking: number,
  excessiveIdleMins: number
): number {
  const penalty =
    overspeeds * 4 + harshBraking * 3.5 + Math.floor(excessiveIdleMins / 10) * 1.5;
  return Math.max(42, Math.min(100, Math.round(100 - penalty)));
}

const PROVINCE_PREFIXES = ['WP ND', 'CP ND', 'SP NE', 'NP NB', 'NC ND', 'NW NB', 'EP NA', 'SG ND', 'UP NB'];

function getSriLankaPlate(index: number): string {
  if (index < LAL_PLATES.length) return LAL_PLATES[index];
  const prefix = PROVINCE_PREFIXES[index % PROVINCE_PREFIXES.length];
  const num = 1040 + index * 73;
  return `${prefix}-${String(num).slice(0, 4)}`;
}

const TOTAL_LAL_BUSES = 100;

function createLALFleet() {
  const buses: Bus[] = [];
  const drivers: Driver[] = [];

  for (let i = 0; i < TOTAL_LAL_BUSES; i++) {
    const busId = `lal-bus-${101 + i}`;
    const driverId = `lal-drv-${101 + i}`;
    const imei = `3596321084${String(10000 + i * 173).slice(0, 5)}`;

    const presetRouteIndices = [0, 2, 0, 5, 3, 5, 6];
    const route =
      i < presetRouteIndices.length
        ? SEED_ROUTES[presetRouteIndices[i]]
        : SEED_ROUTES[i % SEED_ROUTES.length];
    const presetProgress = [0.25, 0.74, 0.80, 0.44, 0.93, 0.64, 0.45];
    const progress =
      i < 7
        ? presetProgress[i]
        : ((i * 0.073) + 0.12) % 0.92;
    const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const pos = interpolateAlongPolyline(route.path, progress, direction);
    const townMeta = resolveNearestSriLankaTown(pos.lat, pos.lng);

    // 100 Lanka Ashok Leyland Buses: 76 Moving, 12 Idle, 12 Offline
    let status: BusStatus = 'moving';
    if (i === 5 || (i >= 76 && i < 87)) status = 'idle';
    else if (i === 8 || (i >= 87 && i < 98)) status = 'offline';

    const speedLimitKmh = route.id === 'route-ex01' ? 100 : 75;
    const presetSpeeds = [52, 85, 60, 60, 56, 0, 51, 58, 0, 62, 55, 67, 54, 60, 0, 59, 0, 56];
    const speedKmh =
      status === 'moving'
        ? presetSpeeds[i] ?? (48 + ((i * 7) % 34))
        : 0;

    // CAN-Bus & Ultrasonic Fuel Sensor telemetry
    const fuelTankCapacityLiters = 250;
    const fuelLevelPct = i === 0 ? 68 : i === 8 ? 32 : 52 + ((i * 9) % 44);
    const fuelLevelLiters = Math.round(
      (fuelLevelPct / 100) * fuelTankCapacityLiters
    );
    const kmPerLiter = Number(
      (route.avgKmPerLiter + ((i % 5) - 2) * 0.12).toFixed(2)
    );
    const fuelTheftDetected = i === 8; // Sudden 24L drop while parked/offline
    const fuelDropLiters = i === 8 ? 24 : 0;

    // Automated Driver Behavior Scorecard metrics
    const isHillRoute = route.id === 'route-01' || route.id === 'route-47';
    const overspeedCountWeek = i === 2 ? 6 : i % 4 === 0 ? 3 : i % 3;
    const harshBrakingCountWeek = isHillRoute ? 2 + (i % 5) : i % 3;
    const excessiveIdleMinsWeek = 12 + ((i * 7) % 38);
    const driverSafetyScore = computeSafetyScore(
      overspeedCountWeek,
      harshBrakingCountWeek,
      excessiveIdleMinsWeek
    );

    // Every-10,000 km Odometer Service Interval
    const baseIntervals = [40000, 60000, 80000, 110000, 30000, 50000];
    const lastServiceKm = baseIntervals[i % baseIntervals.length];
    const nextServiceDueKm = lastServiceKm + 10000;
    // Make some buses Due Soon (~9,450 km since service) or Overdue (>10,120 km since service)
    const kmSinceService =
      i === 1
        ? 10240 // Overdue
        : i === 3 || i === 9
          ? 9580 // Due Soon (< 500 km left)
          : 3400 + ((i * 620) % 5500);
    const odometerKm = lastServiceKm + kmSinceService;
    const serviceStatus: ServiceStatus =
      odometerKm >= nextServiceDueKm
        ? 'overdue'
        : nextServiceDueKm - odometerKm <= 800
          ? 'due_soon'
          : 'ok';

    const driverName = DRIVER_NAMES[i % DRIVER_NAMES.length];
    const driverPhone = `+94 7${(i % 7) + 1} ${String(2200000 + i * 31415).slice(0, 7)}`;

    drivers.push({
      id: driverId,
      name: driverName,
      phone: driverPhone,
      licenseNumber: `B${2410000 + i * 913}`,
      assignedBusId: busId,
      safetyScore: driverSafetyScore,
      overspeedCountWeek,
      harshBrakingCountWeek,
      harshCorneringCountWeek: isHillRoute ? 2 + (i % 3) : 1,
      excessiveIdleMinsWeek,
      hillCountryRoute:
        route.id === 'route-01'
          ? 'A1 Kadugannawa Pass'
          : route.id === 'route-47'
            ? 'A5 Nuwara Eliya / Ramboda'
            : route.name,
    });

    // Custom display route labels matching the uploaded image for top cards
    const customStartEnd: [string, string][] = [
      ['Colombo', 'Pettah'],
      ['Matara', 'Kottawa'],
      ['Colombo', 'Pettah'],
      ['Colombo', 'Pettah'],
      ['Badulla', 'Kandy'],
      ['Trincomalee', 'Colombo'],
      ['Colombo', 'Pettah'],
    ];

    const startTown =
      i < 7
        ? customStartEnd[i][0]
        : direction === 1
          ? route.startTown
          : route.endTown;
    const endTown =
      i < 7
        ? customStartEnd[i][1]
        : direction === 1
          ? route.endTown
          : route.startTown;

    buses.push({
      id: busId,
      numberPlate: getSriLankaPlate(i),
      model: LAL_MODELS[i % LAL_MODELS.length],
      driverId,
      driverName,
      driverPhone,
      imei,
      routeId: route.id,
      routeName: route.name,
      routeNumber: route.routeNumber,
      startTown,
      endTown,
      province: townMeta.province,
      district: townMeta.district,
      currentTown: townMeta.name,
      status,
      lat: pos.lat,
      lng: pos.lng,
      prevLat: pos.lat,
      prevLng: pos.lng,
      speedKmh,
      maxSpeedTodayKmh: Math.max(speedKmh, 68 + (i % 24)),
      speedLimitKmh,
      heading: Math.round(pos.heading),
      engineOn: status === 'moving' || status === 'idle',
      distanceTodayKm: i === 0 ? 64 : Number((84 + (i * 12.3) % 190).toFixed(1)),
      lastUpdated:
        status === 'offline'
          ? Date.now() - 22 * 60 * 1000
          : Date.now() - (i % 4) * 1000,
      progressAlongRoute: progress,
      prevProgressAlongRoute: progress,
      direction,
      trackingMode: 'simulation',
      totalRouteKm: route.distanceKm,
      remainingDistanceKm: Number(
        (route.distanceKm * (direction === 1 ? 1 - progress : progress)).toFixed(1)
      ),
      etaMinutes: Math.max(
        5,
        Math.round(
          ((route.distanceKm * (direction === 1 ? 1 - progress : progress)) /
            Math.max(40, speedKmh || 55)) *
            60
        )
      ),
      estimatedArrivalTime: '10:35 AM',

      fuelLevelLiters,
      fuelTankCapacityLiters,
      fuelLevelPct,
      kmPerLiter,
      engineRpm: status === 'moving' ? 1450 + (i % 5) * 90 : status === 'idle' ? 750 : 0,
      coolantTempC: i === 0 ? 87 : status === 'offline' ? 42 : 84 + (i % 6),
      fuelTheftDetected,
      fuelDropLiters,

      driverSafetyScore,
      overspeedCountWeek,
      harshBrakingCountWeek,
      excessiveIdleMinsWeek,

      odometerKm,
      lastServiceKm,
      nextServiceDueKm,
      serviceStatus,
      workshopLocation: WORKSHOPS[i % WORKSHOPS.length],

      // 4. Passenger Occupancy & Cabin Climate Telemetry
      ...(() => {
        const modelStr = LAL_MODELS[i % LAL_MODELS.length];
        const isAc =
          modelStr.includes('AC') || modelStr.includes('Luxury') || modelStr.includes('Smart');
        const seatCapacity = modelStr.includes('54')
          ? 54
          : modelStr.includes('42')
            ? 42
            : 48;
        const passengerCount =
          status === 'offline'
            ? 0
            : status === 'idle'
              ? Math.min(seatCapacity, 12 + ((i * 5) % 22))
              : Math.min(seatCapacity, 26 + ((i * 11) % (seatCapacity - 22)));
        const cabinTempC = status === 'offline' ? 30 : isAc ? 22 + (i % 3) : 28 + (i % 3);

        // 5. Digital Twin Predictive Maintenance Health
        const brakePadWearPct = Math.max(
          18,
          Math.min(
            96,
            (isHillRoute ? 68 : 88) -
              Math.round((kmSinceService / 10000) * 38) -
              harshBrakingCountWeek * 2
          )
        );
        const tireHealthPct = Math.max(
          32,
          Math.min(98, 92 - Math.round((odometerKm % 35000) / 620))
        );
        const oilLifePct = Math.max(
          4,
          Math.min(100, Math.round(((10000 - kmSinceService) / 10000) * 100))
        );
        const batteryVoltage = Number(
          (status === 'offline' ? 24.1 + (i % 4) * 0.2 : 27.4 + (i % 5) * 0.15).toFixed(1)
        );
        const healthScore = Math.round(
          brakePadWearPct * 0.32 +
            tireHealthPct * 0.24 +
            oilLifePct * 0.28 +
            (serviceStatus === 'overdue' ? 4 : serviceStatus === 'due_soon' ? 10 : 16)
        );
        const predictedFailureRisk: 'low' | 'moderate' | 'high' =
          healthScore < 52 || serviceStatus === 'overdue' || brakePadWearPct < 30
            ? 'high'
            : healthScore < 72 || serviceStatus === 'due_soon' || brakePadWearPct < 48
              ? 'moderate'
              : 'low';
        const dtcCodes: string[] = [];
        if (serviceStatus === 'overdue') dtcCodes.push('J1939-SPN914 Service Interval Past');
        if (brakePadWearPct < 34) dtcCodes.push('J1939-SPN1087 Front Lining Wear');
        if (fuelTheftDetected) dtcCodes.push('CAN-FUEL-09 Stationary Tank Anomaly');

        return {
          seatCapacity,
          passengerCount,
          cabinTempC,
          acOn: isAc && status !== 'offline',
          healthScore,
          brakePadWearPct,
          tireHealthPct,
          batteryVoltage,
          oilLifePct,
          predictedFailureRisk,
          dtcCodes,
        };
      })(),
    });
  }

  return { buses, drivers };
}

const lalFleet = createLALFleet();

export const SEED_BUSES: Bus[] = lalFleet.buses;
export const SEED_DRIVERS: Driver[] = lalFleet.drivers;

export const SEED_GEOFENCES: Geofence[] = [
  {
    id: 'geo-1',
    name: 'Lanka Ashok Leyland Homagama Main Depot',
    type: 'depot',
    lat: 6.8432,
    lng: 80.0045,
    radiusMeters: 2800,
    province: 'Western',
    district: 'Colombo',
  },
  {
    id: 'geo-2',
    name: 'Pettah Central Bus Stand, Colombo',
    type: 'town',
    lat: 6.9344,
    lng: 79.8528,
    radiusMeters: 2200,
    province: 'Western',
    district: 'Colombo',
  },
  {
    id: 'geo-3',
    name: 'Kandy Goods Shed Bus Stand',
    type: 'town',
    lat: 7.2906,
    lng: 80.6337,
    radiusMeters: 2200,
    province: 'Central',
    district: 'Kandy',
  },
  {
    id: 'geo-4',
    name: 'A1 Kadugannawa Hairpin Descent Zone',
    type: 'hazard',
    lat: 7.2548,
    lng: 80.5218,
    radiusMeters: 3500,
    province: 'Central',
    district: 'Kandy',
    speedAdvisoryKmh: 40,
  },
  {
    id: 'geo-5',
    name: 'A5 Ramboda Pass Mist & Brake Check Zone',
    type: 'hazard',
    lat: 7.0568,
    lng: 80.6955,
    radiusMeters: 4200,
    province: 'Central',
    district: 'Nuwara Eliya',
    speedAdvisoryKmh: 35,
  },
  {
    id: 'geo-6',
    name: 'Matara Southern Expressway Hub (E01)',
    type: 'depot',
    lat: 5.9485,
    lng: 80.5469,
    radiusMeters: 2600,
    province: 'Southern',
    district: 'Matara',
  },
  {
    id: 'geo-7',
    name: 'Jaffna Northern Regional Bus Terminal',
    type: 'depot',
    lat: 9.6615,
    lng: 80.0255,
    radiusMeters: 2600,
    province: 'Northern',
    district: 'Jaffna',
  },
];

export const SEED_WEATHER_CITIES: CityWeather[] = [
  {
    city: 'Colombo',
    lat: 6.9344,
    lng: 79.8528,
    tempC: 29,
    humidityPct: 78,
    windKmh: 18,
    rainMm: 0.4,
    condition: 'partly_cloudy',
    advisory: 'Clear Western Expressway visibility',
  },
  {
    city: 'Kandy',
    lat: 7.2906,
    lng: 80.6337,
    tempC: 24,
    humidityPct: 84,
    windKmh: 12,
    rainMm: 4.2,
    condition: 'rain',
    advisory: 'Wet road surface on A1 Kadugannawa approach',
  },
  {
    city: 'Nuwara Eliya',
    lat: 6.9708,
    lng: 80.7672,
    tempC: 16,
    humidityPct: 91,
    windKmh: 21,
    rainMm: 6.8,
    condition: 'hill_mist',
    advisory: 'Dense hill mist on A5 Ramboda — 35 km/h advisory',
  },
  {
    city: 'Galle',
    lat: 6.0328,
    lng: 80.2168,
    tempC: 28,
    humidityPct: 81,
    windKmh: 24,
    rainMm: 1.8,
    condition: 'partly_cloudy',
    advisory: 'Moderate coastal crosswinds on E01 Southern Expy',
  },
  {
    city: 'Jaffna',
    lat: 9.6615,
    lng: 80.0255,
    tempC: 31,
    humidityPct: 70,
    windKmh: 22,
    rainMm: 0,
    condition: 'clear',
    advisory: 'Optimal A9 Northern highway conditions',
  },
  {
    city: 'Trincomalee',
    lat: 8.5711,
    lng: 81.2335,
    tempC: 30,
    humidityPct: 75,
    windKmh: 19,
    rainMm: 2.5,
    condition: 'rain',
    advisory: 'Northeast monsoon showers along A6 corridor',
  },
];

export const SEED_DISPATCH_MESSAGES: DispatchMessage[] = [
  {
    id: 'dsp-101',
    busId: SEED_BUSES[0].id,
    numberPlate: SEED_BUSES[0].numberPlate,
    driverName: SEED_BUSES[0].driverName,
    priority: 'routine',
    message: 'Maintain scheduled headway into Kandy Goods Shed terminal.',
    timestamp: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
    status: 'acknowledged',
    sender: 'Control Room (Colombo)',
  },
  {
    id: 'dsp-102',
    busId: SEED_BUSES[4].id,
    numberPlate: SEED_BUSES[4].numberPlate,
    driverName: SEED_BUSES[4].driverName,
    priority: 'advisory',
    message: 'Mist advisory active at Ramboda Pass. Engage exhaust retarder on descent.',
    timestamp: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    status: 'delivered',
    sender: 'Fleet Safety Control',
  },
];

function buildExactRoadTripPoints(bus: Bus, route: Route) {
  const pts = [];
  const count = 48;
  const startMs = Date.now() - 3 * 3600 * 1000;
  for (let i = 0; i <= count; i++) {
    const p = i / count;
    const pos = interpolateAlongPolyline(route.path, p, 1);
    const townMeta = resolveNearestSriLankaTown(pos.lat, pos.lng);
    const isStop = i === 12 || i === 28;
    const isOverspeed = i === 18 || i === 36;
    const spd = isStop ? 0 : isOverspeed ? bus.speedLimitKmh + 14 : 56 + ((i * 3) % 16);

    pts.push({
      lat: pos.lat,
      lng: pos.lng,
      speedKmh: spd,
      heading: Math.round(pos.heading),
      progress: p,
      timestamp: new Date(startMs + i * 180 * 1000).toISOString(),
      town: townMeta.name,
      isStopPoint: isStop,
      isOverspeed,
      event:
        i === 0
          ? `Departed ${route.startTown}`
          : i === count
            ? `Arrived at ${route.endTown}`
            : isOverspeed
              ? `Overspeed (${spd} km/h) near ${townMeta.name}`
              : isStop
                ? `Stopped at ${townMeta.name}`
                : undefined,
    });
  }
  return pts;
}

export const SEED_TRIPS: Trip[] = SEED_BUSES.slice(0, 5).map((bus) => {
  const route =
    SEED_ROUTES.find((r) => r.id === bus.routeId) || SEED_ROUTES[0];
  return {
    id: `trip-${bus.id}`,
    busId: bus.id,
    numberPlate: bus.numberPlate,
    model: bus.model,
    routeId: route.id,
    routeName: route.name,
    driverName: bus.driverName,
    date: new Date().toISOString().slice(0, 10),
    startTime: '06:15 AM',
    endTime: '09:45 AM',
    distanceKm: route.distanceKm,
    avgSpeedKmh: 56,
    maxSpeedKmh: 88,
    pathHistory: buildExactRoadTripPoints(bus, route),
  };
});

export const SEED_ALERTS: Alert[] = [
  {
    id: 'alt-fuel-1',
    type: 'fuel_theft',
    severity: 'critical',
    busId: SEED_BUSES[8].id,
    numberPlate: SEED_BUSES[8].numberPlate,
    title: `Ultrasonic Fuel Theft Alert: ${SEED_BUSES[8].numberPlate} (-24L)`,
    message: `CAN-Bus ultrasonic sensor detected a sudden 24 Liter fuel drop while stationary near ${SEED_BUSES[8].currentTown}.`,
    town: SEED_BUSES[8].currentTown,
    timestamp: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
    acknowledged: false,
    lat: SEED_BUSES[8].lat,
    lng: SEED_BUSES[8].lng,
  },
  {
    id: 'alt-srv-1',
    type: 'service_due',
    severity: 'warning',
    busId: SEED_BUSES[1].id,
    numberPlate: SEED_BUSES[1].numberPlate,
    title: `10,000 km Service Overdue: ${SEED_BUSES[1].numberPlate}`,
    message: `Odometer reached ${SEED_BUSES[1].odometerKm.toLocaleString()} km (240 km past 70,000 km interval). Schedule at ${SEED_BUSES[1].workshopLocation}.`,
    town: SEED_BUSES[1].currentTown,
    timestamp: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
    acknowledged: false,
    lat: SEED_BUSES[1].lat,
    lng: SEED_BUSES[1].lng,
  },
  {
    id: 'alt-brk-1',
    type: 'harsh_braking',
    severity: 'warning',
    busId: SEED_BUSES[4].id,
    numberPlate: SEED_BUSES[4].numberPlate,
    title: `Hill-Country Harsh Braking: ${SEED_BUSES[4].numberPlate}`,
    message: `Deceleration > 0.45G recorded on A5 Nuwara Eliya / Ramboda Pass descent. Driver score adjusted.`,
    town: SEED_BUSES[4].currentTown,
    timestamp: new Date(Date.now() - 19 * 60 * 1000).toISOString(),
    acknowledged: false,
    lat: SEED_BUSES[4].lat,
    lng: SEED_BUSES[4].lng,
  },
  {
    id: 'alt-1',
    type: 'overspeed',
    severity: 'critical',
    busId: SEED_BUSES[2].id,
    numberPlate: SEED_BUSES[2].numberPlate,
    title: `${SEED_BUSES[2].numberPlate} Overspeeding (86 km/h)`,
    message: `Exceeded ${SEED_BUSES[2].speedLimitKmh} km/h limit near ${SEED_BUSES[2].currentTown}.`,
    town: SEED_BUSES[2].currentTown,
    timestamp: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    acknowledged: true,
    lat: SEED_BUSES[2].lat,
    lng: SEED_BUSES[2].lng,
  },
];
