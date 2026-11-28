import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient } from 'socket.io-client';
import { hardwareRepo } from '../db/hardwareStore';
import { realTelemetryProcessor } from '../integrations/gps/telemetryProcessor';
import { gpsAdapterManager } from '../integrations/gps/adapters/adapterManager';
import { mediaGatewayService } from '../services/mediaGateway';
import { fleetSimulator } from '../simulator/gpsSimulator';
import { createExpressApp, initializeRealtimeInfrastructure } from '../index';

function tmpStateCleanup(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perovin-test-'));
  return dir;
}

test('PEROVIN Real-World GPS, 4-CH CCTV, Security, Multi-Bus & Watchdog Integration Suite', async (t) => {
  const tmpDir = tmpStateCleanup();
  // Redirect singleton hardwareRepo state file into temp dir cleanly for test isolation
  (hardwareRepo as unknown as { stateFilePath: string }).stateFilePath = path.join(
    tmpDir,
    'state.json'
  );

  // Spin up a local test Media Gateway (emulating MediaMTX v3 REST API + WHEP SDP)
  let ch4Online = false;
  let mdvrOnline = true;
  const mockGatewayApp = express();
  mockGatewayApp.use(express.text({ type: '*/*' }));
  mockGatewayApp.get('/v3/paths/get/*', (req, res) => {
    if (!mdvrOnline) {
      res.status(503).json({ error: 'MDVR tunnel down' });
      return;
    }
    const rawPath = (req.params as unknown as Record<string, string | string[]>)[0];
    const streamPath = Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '';
    if (streamPath.endsWith('/ch4') && !ch4Online) {
      res.json({ ready: false });
      return;
    }
    res.json({ ready: true });
  });
  mockGatewayApp.post('/*/whep', (_req, res) => {
    res.status(201).setHeader('Content-Type', 'application/sdp').send('v=0\r\no=- 0 0 IN IP4 127.0.0.1\r\n');
  });

  const gatewayServer = http.createServer(mockGatewayApp);
  await new Promise<void>((resolve) => gatewayServer.listen(0, '127.0.0.1', resolve));
  const gwAddr = gatewayServer.address() as { port: number };
  process.env.MEDIA_GATEWAY_API_URL = `http://127.0.0.1:${gwAddr.port}`;
  process.env.MEDIA_GATEWAY_WEBRTC_URL = `http://127.0.0.1:${gwAddr.port}`;
  mediaGatewayService.refreshConfigStatus();

  const app = createExpressApp();
  const apiServer = http.createServer(app);
  const io = new SocketIOServer(apiServer, { cors: { origin: '*' } });
  initializeRealtimeInfrastructure(io);

  await new Promise<void>((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
  const apiPort = (apiServer.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  t.after(async () => {
    fleetSimulator.stop();
    gpsAdapterManager.stopAll();
    realTelemetryProcessor.stopWatchdog();
    mediaGatewayService.dispose();
    hardwareRepo.dispose();
    io.close();
    apiServer.close();
    gatewayServer.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // 1. Auth & Password Verification
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'fleet@ashokleyland.lk',
      password: 'wrong-password',
    }),
  });
  assert.equal(badLogin.status, 401);

  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'fleet@ashokleyland.lk',
      password: process.env.DEFAULT_ADMIN_PASSWORD || 'LalAdmin@2026',
    }),
  });
  assert.equal(adminLogin.status, 200);
  const { token: adminToken } = (await adminLogin.json()) as { token: string };

  const viewerLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'viewer@ashokleyland.lk',
      password: process.env.DEFAULT_VIEWER_PASSWORD || 'LalViewer@2026',
    }),
  });
  const { token: viewerToken } = (await viewerLogin.json()) as { token: string };

  // Unauthenticated access to protected real hardware endpoints must return 401
  const unauthVeh = await fetch(`${baseUrl}/api/hardware/vehicles`);
  assert.equal(unauthVeh.status, 401);

  // Switch to REAL HARDWARE MODE & verify strict isolation from Demo endpoints
  const modeSwitch = await fetch(`${baseUrl}/api/hardware/mode`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ mode: 'real_hardware' }),
  });
  assert.equal(modeSwitch.status, 200);

  const demoQuickBlocked = await fetch(`${baseUrl}/api/auth/demo-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'usr-lal-admin' }),
  });
  assert.equal(demoQuickBlocked.status, 403);

  const snapInRealMode = await (await fetch(`${baseUrl}/api/snapshot`)).json() as {
    buses: unknown[];
    mode: string;
  };
  assert.equal(snapInRealMode.mode, 'real_hardware');
  assert.equal(snapInRealMode.buses.length, 0);

  // RBAC: Viewer cannot register buses
  const viewerCreate = await fetch(`${baseUrl}/api/hardware/vehicles`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${viewerToken}`,
    },
    body: JSON.stringify({
      vehicleCode: 'BUS-999',
      registrationNumber: 'WP ND-9999',
      model: 'LAL Viking 54-Seater',
      routeId: 'route-01',
    }),
  });
  assert.equal(viewerCreate.status, 403);

  // 2. Register Physical Buses (BUS-001, BUS-002 + scale check for 100+ simultaneous buses)
  const createBus = async (code: string, plate: string) => {
    const r = await fetch(`${baseUrl}/api/hardware/vehicles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        vehicleCode: code,
        registrationNumber: plate,
        model: 'LAL Viking 54-Seater',
        routeId: 'route-01',
      }),
    });
    assert.equal(r.status, 201);
    const body = (await r.json()) as { vehicle: { id: string; vehicleCode: string } };
    return body.vehicle;
  };

  const bus1 = await createBus('BUS-001', 'WP ND-3302');
  const bus2 = await createBus('BUS-002', 'NB-4521');

  // Register 100 additional vehicles concurrently for scalability verification
  for (let i = 3; i <= 105; i++) {
    const plateNum = String(1000 + i).padStart(4, '0');
    hardwareRepo.registerVehicle({
      vehicleCode: `BUS-${String(i).padStart(3, '0')}`,
      registrationNumber: `CP ND-${plateNum}`,
      model: 'LAL Eagle Intercity AC',
      routeId: 'route-01',
    });
  }
  assert.equal(hardwareRepo.listVehicles().length, 105);

  // 3. Register GPS & MDVR Devices and verify anti-misassociation & credential redaction
  const gpsRegRes = await fetch(`${baseUrl}/api/hardware/gps-devices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      imei: '359632108477777',
      manufacturer: 'Teltonika',
      model: 'FMC130',
      protocol: 'http_webhook',
    }),
  });
  assert.equal(gpsRegRes.status, 201);
  const { device: gps1, plainAuthSecret: gpsSecret1 } = (await gpsRegRes.json()) as {
    device: { id: string; imei: string; authSecretHash?: string };
    plainAuthSecret: string;
  };
  assert.equal(gps1.authSecretHash, undefined); // Must never expose hash

  const mdvrRegRes = await fetch(`${baseUrl}/api/hardware/mdvr-devices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      mdvrDeviceId: 'MDVR-LAL-001',
      manufacturer: 'Streamax',
      model: 'X3-H0402',
      protocol: 'rtsp',
      privateHost: '10.8.0.25',
      rtspPort: 554,
      username: 'admin',
      password: 'super-secret-mdvr-password',
    }),
  });
  assert.equal(mdvrRegRes.status, 201);
  const mdvrBody = (await mdvrRegRes.json()) as {
    mdvr: {
      id: string;
      mdvrDeviceId: string;
      hasCredentials: boolean;
      encryptedCredentials?: string;
      password?: string;
      channels: Array<{ channelNumber: number }>;
    };
  };
  assert.equal(mdvrBody.mdvr.hasCredentials, true);
  assert.equal(mdvrBody.mdvr.encryptedCredentials, undefined);
  assert.equal(mdvrBody.mdvr.password, undefined);
  assert.equal(mdvrBody.mdvr.channels.length, 4);

  // Assign GPS & MDVR to BUS-001
  const asgnGps = await fetch(`${baseUrl}/api/hardware/assignments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      vehicleId: bus1.id,
      deviceType: 'gps',
      deviceRecordId: gps1.id,
    }),
  });
  assert.equal(asgnGps.status, 200);

  // Prevent assigning same GPS IMEI to BUS-002 (409 Conflict anti-misassociation)
  const misassign = await fetch(`${baseUrl}/api/hardware/assignments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      vehicleId: bus2.id,
      deviceType: 'gps',
      deviceRecordId: gps1.id,
    }),
  });
  assert.equal(misassign.status, 409);

  const asgnMdvr = await fetch(`${baseUrl}/api/hardware/assignments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      vehicleId: bus1.id,
      deviceType: 'mdvr',
      deviceRecordId: mdvrBody.mdvr.id,
    }),
  });
  assert.equal(asgnMdvr.status, 200);

  // 4. Real GPS Ingestion Validation, Auth, Movement & Socket.IO Broadcast
  const socket = ioClient(baseUrl, { auth: { token: adminToken } });
  const receivedRealtimeUpdates: unknown[] = [];
  socket.on('real:gps:update', (msg) => receivedRealtimeUpdates.push(msg));
  await new Promise<void>((resolve) => socket.once('connect', resolve));

  // Reject wrong secret (401)
  const wrongSecretIngest = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': 'wrong-key',
    },
    body: JSON.stringify({
      imei: gps1.imei,
      lat: 7.2906,
      lng: 80.6337,
      speedKmh: 58,
      heading: 82,
      ignition: true,
    }),
  });
  assert.equal(wrongSecretIngest.status, 401);

  // Reject unregistered IMEI (403)
  const unknownImei = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': gpsSecret1,
    },
    body: JSON.stringify({
      imei: '999999999999999',
      lat: 7.2906,
      lng: 80.6337,
      speedKmh: 58,
      heading: 82,
      ignition: true,
    }),
  });
  assert.equal(unknownImei.status, 403);

  // Reject invalid coordinate (400)
  const badCoords = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': gpsSecret1,
    },
    body: JSON.stringify({
      imei: gps1.imei,
      lat: 192.5,
      lng: 80.6337,
      speedKmh: 58,
      heading: 82,
      ignition: true,
    }),
  });
  assert.equal(badCoords.status, 400);

  // Valid GPS fix near Kandy
  const goodIngest = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': gpsSecret1,
    },
    body: JSON.stringify({
      imei: gps1.imei,
      lat: 7.2906,
      lng: 80.6337,
      speedKmh: 62,
      heading: 245,
      ignition: true,
      satellites: 12,
      accuracyMeters: 3.5,
    }),
  });
  assert.equal(goodIngest.status, 200);
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(receivedRealtimeUpdates.length >= 1);

  // Test Watchdog Disconnection -> Last-Known Retained -> Recovery
  const staleCheck = realTelemetryProcessor.runWatchdogCheck(Date.now() + 180_000);
  assert.ok(staleCheck.some((v) => v.id === bus1.id && v.latestPosition?.isStaleLastKnown));

  // Recovery packet restores 'connected'
  const recoverIngest = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': gpsSecret1,
    },
    body: JSON.stringify({
      imei: gps1.imei,
      lat: 7.2912,
      lng: 80.6311,
      speedKmh: 48,
      heading: 248,
      ignition: true,
    }),
  });
  assert.equal(recoverIngest.status, 200);
  const vehAfterRecover = hardwareRepo.getVehicle(bus1.id);
  assert.equal(vehAfterRecover?.gpsDevice?.connectionStatus, 'connected');
  assert.equal(vehAfterRecover?.latestPosition?.isStaleLastKnown, false);

  // 5. 4-Channel CCTV Authorization, Offline Channel Handling, Proxy & Cleanup
  const ch1Auth = await (
    await fetch(`${baseUrl}/api/hardware/cctv/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ vehicleId: bus1.id, channelNumber: 1, quality: 'main' }),
    })
  ).json() as {
    authorized: boolean;
    webrtcWhepProxyUrl?: string;
    sessionId?: string;
    status: string;
  };
  assert.equal(ch1Auth.authorized, true);
  assert.equal(ch1Auth.status, 'live');
  assert.ok(ch1Auth.webrtcWhepProxyUrl?.includes('/api/hardware/cctv/proxy/'));

  // Relay SDP offer cleanly via signed proxy token
  const whepRes = await fetch(`${baseUrl}${ch1Auth.webrtcWhepProxyUrl}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/sdp' },
    body: 'v=0\r\n',
  });
  assert.equal(whepRes.status, 201);

  // Tampered token must fail (401)
  const badTokenRes = await fetch(
    `${baseUrl}/api/hardware/cctv/proxy/tampered.token/whep`,
    { method: 'POST', headers: { 'Content-Type': 'application/sdp' }, body: 'v=0\r\n' }
  );
  assert.equal(badTokenRes.status, 401);

  // Disconnected Channel 4 must return offline honestly
  const ch4Auth = await (
    await fetch(`${baseUrl}/api/hardware/cctv/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ vehicleId: bus1.id, channelNumber: 4, quality: 'main' }),
    })
  ).json() as { authorized: boolean; status: string; streamType: string };
  assert.equal(ch4Auth.authorized, false);
  assert.equal(ch4Auth.status, 'offline');
  assert.equal(ch4Auth.streamType, 'unavailable');

  // Closing active CCTV session decrements active stream counter and writes VIEW_END audit log
  assert.equal(hardwareRepo.getActiveCctvStreamCount(), 1);
  await fetch(`${baseUrl}/api/hardware/cctv/stop`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${viewerToken}`,
    },
    body: JSON.stringify({ sessionId: ch1Auth.sessionId }),
  });
  assert.equal(hardwareRepo.getActiveCctvStreamCount(), 0);

  // MDVR offline outage check
  mdvrOnline = false;
  const ch1Outage = await (
    await fetch(`${baseUrl}/api/hardware/cctv/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ vehicleId: bus1.id, channelNumber: 1, quality: 'main' }),
    })
  ).json() as { authorized: boolean; status: string };
  assert.equal(ch1Outage.authorized, false);
  assert.equal(ch1Outage.status, 'offline');

  // Audit log captured VIEW_START, VIEW_END & probes cleanly
  const auditLogs = hardwareRepo.listCctvAccessLogs();
  assert.ok(auditLogs.some((l) => l.action === 'VIEW_START' && l.channelNumber === 1));
  assert.ok(auditLogs.some((l) => l.action === 'VIEW_END' && l.channelNumber === 1));

  socket.disconnect();
});

test('GPS TCP JSON / NMEA-0183 ($GPRMC) & MQTT Message Adapter Parsing', async (t) => {
  const net = await import('node:net');
  const tmpDir = tmpStateCleanup();
  (hardwareRepo as unknown as { stateFilePath: string }).stateFilePath = path.join(
    tmpDir,
    'state2.json'
  );

  // Register vehicle + GPS device for adapter checks
  const veh = hardwareRepo.registerVehicle({
    vehicleCode: 'BUS-TCP-1',
    registrationNumber: 'CP NC-8814',
    model: 'LAL Eagle Intercity AC',
    routeId: 'route-01',
  });
  const { device, plainAuthSecret } = hardwareRepo.registerGpsDevice({
    imei: '359632108411111',
    manufacturer: 'Generic',
    model: 'TCP-NMEA',
    protocol: 'tcp_nmea_json',
  });
  hardwareRepo.assignDeviceToVehicle(veh.id, 'gps', device.id, 'test@perovin.lk');

  process.env.GPS_TCP_PORT = '0'; // bind ephemeral port via manual listen below? Wait: adapter checks Number(GPS_TCP_PORT || 0) -> use fixed high ephemeral port
  const ephemeralPort = 45027;
  process.env.GPS_TCP_PORT = String(ephemeralPort);
  gpsAdapterManager.tcpAdapter.start();

  t.after(() => {
    gpsAdapterManager.tcpAdapter.stop();
    delete process.env.GPS_TCP_PORT;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await new Promise((r) => setTimeout(r, 80));

  // Connect via real TCP socket and transmit authenticated JSON + framed NMEA $GPRMC sentence
  const client = net.createConnection({ port: ephemeralPort, host: '127.0.0.1' });
  const responses: string[] = [];
  client.on('data', (d) => responses.push(d.toString('utf8')));
  await new Promise<void>((resolve) => client.once('connect', resolve));

  client.write(
    JSON.stringify({
      imei: device.imei,
      secret: plainAuthSecret,
      lat: 6.9344,
      lng: 79.8528,
      speedKmh: 45,
      heading: 90,
      ignition: true,
    }) + '\n'
  );

  // Build valid NMEA GPRMC sentence with exact XOR checksum for Colombo/Gampaha (0700.0000,N,08000.0000,E)
  const nmeaBody = 'GPRMC,101500.00,A,0700.0000,N,08000.0000,E,32.4,120.0,181126,,,A';
  let cs = 0;
  for (let i = 0; i < nmeaBody.length; i++) cs ^= nmeaBody.charCodeAt(i);
  const csHex = cs.toString(16).toUpperCase().padStart(2, '0');
  client.write(`$PRV,${device.imei},${plainAuthSecret},$${nmeaBody}*${csHex}\n`);

  await new Promise((r) => setTimeout(r, 120));
  client.destroy();

  const joined = responses.join('');
  assert.ok(joined.includes('"ok":true'));
  const updated = hardwareRepo.getVehicle(veh.id);
  assert.ok(updated?.latestPosition);
  assert.equal(Math.round(updated!.latestPosition!.lat), 7);
  assert.equal(Math.round(updated!.latestPosition!.lng), 80);

  // Also test MQTT payload handler directly
  gpsAdapterManager.mqttAdapter.handleMqttMessage(
    `perovin/fleet/${device.imei}/gps`,
    JSON.stringify({
      imei: device.imei,
      secret: plainAuthSecret,
      lat: 7.1234,
      lng: 80.2345,
      speedKmh: 55,
      heading: 180,
      ignition: true,
    })
  );
  const afterMqtt = hardwareRepo.getVehicle(veh.id);
  assert.equal(afterMqtt?.latestPosition?.lat, 7.1234);
  assert.equal(afterMqtt?.latestPosition?.speedKmh, 55);
  assert.equal(afterMqtt?.latestPosition?.protocol, 'mqtt_json');

  // Test Wi-Fi UDP GPS Module datagram (ESP32 + NEO-6M over Wi-Fi with RSSI & SSID)
  gpsAdapterManager.wifiUdpAdapter.handleDatagram(
    JSON.stringify({
      imei: device.imei,
      secret: plainAuthSecret,
      lat: 6.9512,
      lng: 79.8615,
      speed: 52,
      heading: 115,
      rssi: -54,
      ssid: 'Coach-WiFi-2.4G',
      ignition: true,
    }),
    '192.168.8.145'
  );
  const afterWifi = hardwareRepo.getVehicle(veh.id);
  assert.equal(afterWifi?.latestPosition?.lat, 6.9512);
  assert.equal(afterWifi?.latestPosition?.protocol, 'wifi_udp');
  assert.equal(afterWifi?.latestPosition?.signalQuality, 'excellent');
  assert.equal(afterWifi?.gpsDevice?.wifiSsid, 'Coach-WiFi-2.4G');
  assert.equal(afterWifi?.gpsDevice?.wifiRssiDbm, -54);
  assert.equal(afterWifi?.gpsDevice?.localIp, '192.168.8.145');
});

test('Zero-Touch Plug & Claim ESP32-C3 Provisioning, Claim & Live Ingestion', async (t) => {
  const tmpDir = tmpStateCleanup();
  (hardwareRepo as unknown as { stateFilePath: string }).stateFilePath = path.join(
    tmpDir,
    'state3.json'
  );

  const app = createExpressApp();
  const apiServer = http.createServer(app);
  const io = new SocketIOServer(apiServer, { cors: { origin: '*' } });
  initializeRealtimeInfrastructure(io);
  await new Promise<void>((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
  const apiPort = (apiServer.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  t.after(() => {
    fleetSimulator.stop();
    gpsAdapterManager.stopAll();
    realTelemetryProcessor.stopWatchdog();
    io.close();
    apiServer.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'fleet@ashokleyland.lk',
      password: process.env.DEFAULT_ADMIN_PASSWORD || 'LalAdmin@2026',
    }),
  });
  const { token: adminToken } = (await adminLogin.json()) as { token: string };

  const viewerLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: 'viewer@ashokleyland.lk',
      password: process.env.DEFAULT_VIEWER_PASSWORD || 'LalViewer@2026',
    }),
  });
  const { token: viewerToken } = (await viewerLogin.json()) as { token: string };

  // RBAC: Viewer cannot read fleet provision key; Admin can
  const viewerCfgRes = await fetch(`${baseUrl}/api/hardware/provision-config`, {
    headers: { Authorization: `Bearer ${viewerToken}` },
  });
  assert.equal(viewerCfgRes.status, 403);

  const adminCfgRes = await fetch(`${baseUrl}/api/hardware/provision-config`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminCfgRes.status, 200);
  const { provisionKey } = (await adminCfgRes.json()) as { provisionKey: string };
  assert.ok(provisionKey.length >= 8);

  // Wrong provision key rejected (401)
  const badProv = await fetch(`${baseUrl}/api/hardware/gps/provision`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Provision-Key': 'wrong-provision-key',
    },
    body: JSON.stringify({ deviceId: 'ESP32-AABBCCDDEEFF' }),
  });
  assert.equal(badProv.status, 401);

  // Valid provision on first boot -> 201 + issues deviceKey
  const goodProv = await fetch(`${baseUrl}/api/hardware/gps/provision`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Provision-Key': provisionKey,
    },
    body: JSON.stringify({
      deviceId: 'ESP32-AABBCCDDEEFF',
      ssid: 'Bus-4G-Router',
      ip: '192.168.4.99',
      rssi: -61,
    }),
  });
  assert.equal(goodProv.status, 201);
  const provBody = (await goodProv.json()) as {
    provisioned: boolean;
    alreadyRegistered: boolean;
    imei: string;
    deviceKey: string;
    assigned: boolean;
  };
  assert.equal(provBody.provisioned, true);
  assert.equal(provBody.alreadyRegistered, false);
  assert.equal(provBody.imei, 'ESP32-AABBCCDDEEFF');
  assert.ok(provBody.deviceKey.startsWith('pk_dev_'));
  assert.equal(provBody.assigned, false);

  // Idempotent refresh with valid X-Device-Key keeps existing key
  const refreshProv = await fetch(`${baseUrl}/api/hardware/gps/provision`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Provision-Key': provisionKey,
      'X-Device-Key': provBody.deviceKey,
    },
    body: JSON.stringify({
      deviceId: 'ESP32-AABBCCDDEEFF',
      rssi: -57,
    }),
  });
  assert.equal(refreshProv.status, 200);
  const refreshBody = (await refreshProv.json()) as {
    alreadyRegistered: boolean;
    deviceKey: string | null;
  };
  assert.equal(refreshBody.alreadyRegistered, true);
  assert.equal(refreshBody.deviceKey, null);

  // Unassigned module sending GPS telemetry gets 409, while updating discovery metadata
  const preClaimIngest = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': provBody.deviceKey,
    },
    body: JSON.stringify({
      imei: 'ESP32-AABBCCDDEEFF',
      lat: 6.9271,
      lng: 79.8612,
      speedKmh: 0,
      heading: 0,
      satellites: 9,
      accuracyMeters: 2.1,
      fixValid: true,
      rssi: -55,
    }),
  });
  assert.equal(preClaimIngest.status, 409);

  const gpsRec = hardwareRepo.getInternalGpsDeviceByImei('ESP32-AABBCCDDEEFF');
  assert.ok(gpsRec);
  assert.equal(gpsRec!.connectionStatus, 'connected');
  assert.equal(gpsRec!.satellites, 9);

  // Admin 1-click Plug & Claim: creates BUS-200 and binds ESP32-AABBCCDDEEFF
  const claimRes = await fetch(`${baseUrl}/api/hardware/gps/claim`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      gpsRecordId: gpsRec!.id,
      vehicleCode: 'BUS-200',
      registrationNumber: 'WP NC-7788',
      routeId: 'route-01',
    }),
  });
  assert.equal(claimRes.status, 200);
  const claimBody = (await claimRes.json()) as {
    vehicle: { id: string; vehicleCode: string; registrationNumber: string };
  };
  assert.equal(claimBody.vehicle.vehicleCode, 'BUS-200');
  assert.equal(claimBody.vehicle.registrationNumber, 'WP NC-7788');

  // Claimed ESP32 telemetry now returns 200 with bound vehicleCode
  const liveIngest = await fetch(`${baseUrl}/api/hardware/gps/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Key': provBody.deviceKey,
    },
    body: JSON.stringify({
      imei: 'ESP32-AABBCCDDEEFF',
      lat: 6.9315,
      lng: 79.855,
      speedKmh: 44,
      heading: 95,
      satellites: 11,
      accuracyMeters: 1.8,
      fixValid: true,
      rssi: -53,
    }),
  });
  assert.equal(liveIngest.status, 200);
  const liveBody = (await liveIngest.json()) as {
    accepted: boolean;
    vehicleCode: string;
    registrationNumber: string;
  };
  assert.equal(liveBody.accepted, true);
  assert.equal(liveBody.vehicleCode, 'BUS-200');
  assert.equal(liveBody.registrationNumber, 'WP NC-7788');
});
