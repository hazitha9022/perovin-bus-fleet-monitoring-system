import mongoose, { Schema } from 'mongoose';

/**
 * Multi-Company White-Label SaaS Schemas (with companyId on every tenant table).
 * Also compatible with PostgreSQL + PostGIS (see SQL DDL in README.md).
 */

const PlanSchema = new Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  priceLkrMonthly: { type: Number, required: true },
  maxBuses: { type: Number, required: true },
  historyRetentionDays: { type: Number, required: true },
  features: [{ type: String }],
});

const CompanySchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    subdomain: { type: String, required: true, unique: true },
    logoText: { type: String, default: 'FT' },
    logoUrl: { type: String },
    brandColor: { type: String, default: '#0284c7' },
    brandRgb: { type: String, default: '2 132 199' },
    planId: {
      type: String,
      enum: ['basic', 'standard', 'premium'],
      default: 'standard',
    },
    contactEmail: { type: String, required: true },
    contactPhone: { type: String, required: true },
    province: { type: String, default: 'Western' },
    district: { type: String, default: 'Colombo' },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const UserSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    companyId: { type: String, default: 'lanka-ashok-leyland', index: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    phone: { type: String, required: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: [
        'fleet_admin',
        'fleet_viewer',
        'platform_super_admin',
        'company_admin',
        'company_viewer',
      ],
      required: true,
    },
  },
  { timestamps: true }
);

const BusSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    companyId: { type: String, required: true, index: true },
    companyName: { type: String, required: true },
    numberPlate: { type: String, required: true, index: true },
    model: { type: String, required: true },
    driverId: { type: String, default: null },
    driverName: { type: String, default: '' },
    driverPhone: { type: String, default: '' },
    imei: { type: String, required: true, unique: true, index: true },
    routeId: { type: String, required: true },
    routeName: { type: String, required: true },
    routeNumber: { type: String, required: true },
    province: { type: String, required: true, index: true },
    district: { type: String, required: true, index: true },
    currentTown: { type: String, default: 'Colombo' },
    status: {
      type: String,
      enum: ['moving', 'idle', 'overspeeding', 'parked', 'offline'],
      default: 'moving',
      index: true,
    },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    prevLat: { type: Number, required: true },
    prevLng: { type: Number, required: true },
    speedKmh: { type: Number, default: 0 },
    maxSpeedTodayKmh: { type: Number, default: 0 },
    speedLimitKmh: { type: Number, default: 72 },
    heading: { type: Number, default: 0 },
    engineOn: { type: Boolean, default: true },
    distanceTodayKm: { type: Number, default: 0 },
    lastUpdated: { type: Number, default: () => Date.now() },
  },
  { timestamps: true }
);

const LocationPointSchema = new Schema(
  {
    companyId: { type: String, default: 'lanka-ashok-leyland', index: true },
    vehicleId: { type: String, index: true },
    busId: { type: String, required: true, index: true },
    gpsDeviceId: { type: String, index: true },
    imei: { type: String, required: true, index: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    speedKmh: { type: Number, required: true },
    heading: { type: Number, required: true },
    engineOn: { type: Boolean, default: true },
    accuracyMeters: { type: Number, default: null },
    signalQuality: { type: String, default: 'good' },
    protocol: { type: String, default: 'http_webhook' },
    gpsTimestamp: { type: Date },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
      expires: 60 * 60 * 24 * 30, // 30-day automatic telemetry retention TTL
    },
  },
  { timestamps: false }
);

const VehicleSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    vehicleCode: { type: String, required: true, unique: true, index: true },
    registrationNumber: { type: String, required: true, unique: true, index: true },
    model: { type: String, required: true },
    routeId: { type: String, required: true },
    routeName: { type: String, required: true },
    routeNumber: { type: String, required: true },
    gpsDeviceId: { type: String, default: null, index: true },
    mdvrDeviceId: { type: String, default: null, index: true },
    cameraCount: { type: Number, default: 4 },
    hardwareStatus: {
      type: String,
      enum: ['online', 'partial', 'offline', 'unassigned'],
      default: 'unassigned',
    },
  },
  { timestamps: true }
);

const GPSDeviceSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    imei: { type: String, required: true, unique: true, index: true },
    manufacturer: { type: String, required: true },
    model: { type: String, required: true },
    protocol: { type: String, required: true },
    networkType: { type: String, default: 'wifi' },
    wifiSsid: { type: String, default: '' },
    localIp: { type: String, default: '' },
    wifiRssiDbm: { type: Number, default: null },
    simNumber: { type: String, default: '' },
    authSecretHash: { type: String, required: true },
    authKeyLast4: { type: String, required: true },
    signalQuality: {
      type: String,
      enum: ['excellent', 'good', 'fair', 'weak', 'none'],
      default: 'none',
    },
    satellites: { type: Number, default: 0 },
    accuracyMeters: { type: Number, default: null },
    connectionStatus: {
      type: String,
      enum: ['connected', 'offline', 'signal_weak', 'no_gps_fix'],
      default: 'offline',
    },
    assignedVehicleId: { type: String, default: null, index: true },
    lastSeenAt: { type: Number, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

const CCTVChannelSubSchema = new Schema(
  {
    id: { type: String, required: true },
    mdvrId: { type: String, required: true },
    channelNumber: { type: Number, enum: [1, 2, 3, 4], required: true },
    label: { type: String, required: true },
    enabled: { type: Boolean, default: true },
    streamPath: { type: String, required: true },
    subStreamPath: { type: String, default: '' },
    preferredQuality: { type: String, enum: ['main', 'sub'], default: 'main' },
    status: {
      type: String,
      enum: ['live', 'offline', 'connecting', 'error'],
      default: 'offline',
    },
    lastFrameAt: { type: Number, default: null },
    lastError: { type: String, default: null },
  },
  { _id: false }
);

const MDVRDeviceSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    mdvrDeviceId: { type: String, required: true, unique: true, index: true },
    manufacturer: { type: String, required: true },
    model: { type: String, required: true },
    protocol: { type: String, required: true },
    privateHost: { type: String, default: '' },
    rtspPort: { type: Number, default: 554 },
    apiBaseUrl: { type: String, default: '' },
    encryptedCredentials: { type: String, default: null },
    totalChannels: { type: Number, default: 4 },
    firmwareVersion: { type: String, default: '' },
    connectionStatus: {
      type: String,
      enum: ['connected', 'disconnected', 'reconnecting'],
      default: 'disconnected',
    },
    assignedVehicleId: { type: String, default: null, index: true },
    channels: { type: [CCTVChannelSubSchema], default: [] },
    lastHeartbeatAt: { type: Number, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

const DeviceAssignmentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    vehicleId: { type: String, required: true, index: true },
    vehicleCode: { type: String, required: true },
    deviceType: { type: String, enum: ['gps', 'mdvr'], required: true },
    deviceRecordId: { type: String, required: true, index: true },
    deviceIdentifier: { type: String, required: true },
    assignedBy: { type: String, required: true },
    assignedAt: { type: Number, required: true },
    unassignedAt: { type: Number, default: null },
    replaceReason: { type: String },
  },
  { timestamps: false }
);

const LatestVehiclePositionSchema = new Schema(
  {
    vehicleId: { type: String, required: true, unique: true, index: true },
    gpsDeviceId: { type: String, required: true },
    imei: { type: String, required: true, index: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    speedKmh: { type: Number, required: true },
    heading: { type: Number, required: true },
    gpsTimestamp: { type: Number, required: true },
    serverTimestamp: { type: Number, required: true },
    signalQuality: { type: String, required: true },
    satellites: { type: Number, default: 0 },
    accuracyMeters: { type: Number, default: null },
    ignitionStatus: { type: Boolean, default: false },
    movementStatus: { type: String, required: true },
    fixValid: { type: Boolean, default: false },
    isStaleLastKnown: { type: Boolean, default: false },
    protocol: { type: String, required: true },
    odometerKm: { type: Number },
    batteryVoltage: { type: Number },
  },
  { timestamps: false }
);

const ConnectionEventSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    entityType: {
      type: String,
      enum: ['gps', 'mdvr', 'cctv', 'system'],
      required: true,
    },
    entityId: { type: String, required: true, index: true },
    vehicleId: { type: String, default: null, index: true },
    eventType: { type: String, required: true },
    severity: { type: String, enum: ['info', 'warning', 'error'], required: true },
    message: { type: String, required: true },
    timestamp: {
      type: Number,
      required: true,
      index: true,
    },
  },
  { timestamps: false }
);

const DeviceHealthLogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    deviceType: { type: String, required: true },
    deviceId: { type: String, required: true, index: true },
    vehicleId: { type: String, default: null, index: true },
    status: { type: String, required: true },
    latencyMs: { type: Number, default: null },
    details: { type: String, required: true },
    timestamp: { type: Number, required: true, index: true },
  },
  { timestamps: false }
);

const CCTVAccessLogSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    userEmail: { type: String, required: true },
    userRole: { type: String, required: true },
    vehicleId: { type: String, required: true, index: true },
    registrationNumber: { type: String, required: true },
    channelNumber: { type: Number, required: true },
    action: { type: String, required: true },
    ipAddress: { type: String, required: true },
    tokenJti: { type: String, default: null },
    timestamp: { type: Number, required: true, index: true },
  },
  { timestamps: false }
);

export const PlanModel = mongoose.models.Plan || mongoose.model('Plan', PlanSchema);
export const CompanyModel = mongoose.models.Company || mongoose.model('Company', CompanySchema);
export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const BusModel = mongoose.models.Bus || mongoose.model('Bus', BusSchema);
export const LocationPointModel = mongoose.models.LocationPoint || mongoose.model('LocationPoint', LocationPointSchema);
export const VehicleModel = mongoose.models.Vehicle || mongoose.model('Vehicle', VehicleSchema);
export const GPSDeviceModel = mongoose.models.GPSDevice || mongoose.model('GPSDevice', GPSDeviceSchema);
export const MDVRDeviceModel = mongoose.models.MDVRDevice || mongoose.model('MDVRDevice', MDVRDeviceSchema);
export const DeviceAssignmentModel = mongoose.models.DeviceAssignment || mongoose.model('DeviceAssignment', DeviceAssignmentSchema);
export const LatestVehiclePositionModel = mongoose.models.LatestVehiclePosition || mongoose.model('LatestVehiclePosition', LatestVehiclePositionSchema);
export const ConnectionEventModel = mongoose.models.ConnectionEvent || mongoose.model('ConnectionEvent', ConnectionEventSchema);
export const DeviceHealthLogModel = mongoose.models.DeviceHealthLog || mongoose.model('DeviceHealthLog', DeviceHealthLogSchema);
export const CCTVAccessLogModel = mongoose.models.CCTVAccessLog || mongoose.model('CCTVAccessLog', CCTVAccessLogSchema);
