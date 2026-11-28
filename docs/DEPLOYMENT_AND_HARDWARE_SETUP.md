# PEROVIN Real-World Bus GPS & 4-Channel CCTV Deployment & Hardware Setup Guide

This guide covers connecting physical vehicle GPS trackers and 4-channel 4G/5G MDVRs installed on Sri Lankan fleet coaches to the existing Express + Socket.IO + 3D GLB platform without modifying the UI or fabricating data.

---

## 1. Security & Secrets Configuration (`.env`)

1. Copy `.env.example` to `.env` on the production host.
2. Generate three independent 64-character hex secrets (`openssl rand -hex 32`) for:
   - `JWT_SECRET` (operator session signing)
   - `MASTER_ENCRYPTION_KEY` (AES-256-GCM encryption at rest for MDVR credentials)
   - `STREAM_SIGNING_SECRET` (HMAC-SHA256 short-lived CCTV playback token signing)
3. Set `DEFAULT_SYSTEM_MODE=real_hardware` and strong non-default `DEFAULT_ADMIN_PASSWORD` / `DEFAULT_VIEWER_PASSWORD`.
4. Terminate public traffic over **HTTPS / WSS (TLS 1.3)** using Nginx or Caddy reverse-proxying port `4000` (API + Socket.IO) and serving `dist/` static build. Never expose raw port `4000`, port `9997` (MediaMTX API), or port `5027` without firewall allowlists.

---

## 2. Database & Retention Setup

- Set `MONGODB_URI` (MongoDB 6/7/8 replica set or MongoDB Atlas) for full persistent collections:
  - `vehicles`, `gpsdevices`, `mdvrdevices`, `deviceassignments`, `latestvehiclepositions`, `locationpoints` (30-day automatic TTL index), `connectionevents`, `devicehealthlogs`, `cctvaccesslogs`, `users`.
- High-frequency GPS writes are buffered in `HardwareRepository` and flushed in batches cleanly while maintaining instant O(1) lookup on `latestvehiclepositions`.

---

## 3. Physical GPS Tracker Configuration

Open **Hardware & CCTV -> Bus, GPS & 4-CH MDVR Registration**:
1. Register the physical coach (e.g. `BUS-001`, registration plate `WP ND-3302`).
2. Register the tracker module (`IMEI`, manufacturer, model, protocol adapter). Copy the one-time **Device Auth Key (`pk_dev_...`)** generated on creation.
3. Bind the GPS module exclusively to `BUS-001`.

### Transport Option A — HTTPS Webhook / REST (`POST /api/hardware/gps/ingest`)
Configure the device or upstream cellular gateway to POST JSON every 5–15s:
```json
POST https://your-domain.lk/api/hardware/gps/ingest
Headers:
  Content-Type: application/json
  X-Device-Key: pk_dev_<generated-secret>

Body:
{
  "imei": "359632108499999",
  "lat": 7.2906,
  "lng": 80.6337,
  "speedKmh": 54,
  "heading": 112,
  "ignition": true,
  "satellites": 11,
  "accuracyMeters": 4.2,
  "fixValid": true,
  "gpsTimestamp": "2026-11-18T15:30:00Z"
}
```

### Transport Option B — MQTT over TLS (`mqtts://`)
1. Deploy Mosquitto or EMQX with TLS client/username auth (`MQTT_BROKER_URL=mqtts://...`).
2. Configure devices to publish JSON packets matching the schema above (including `imei` and `secret`, unless broker ACL enforces mTLS client identity with `MQTT_REQUIRE_PAYLOAD_SECRET=false`) to `perovin/fleet/<IMEI>/gps`.

### Transport Option C — Raw TCP Socket (`GPS_TCP_PORT=5027`)
1. Supports line-delimited JSON or `$PRV,<IMEI>,<SECRET>,$GPRMC,...*CS` NMEA frames immediately.
2. Vendor-specific binary decoders (`Teltonika Codec 8/8E`, `Concox GT06`, `JT/T 808`) are isolated in `server/integrations/gps/adapters/tcpAdapter.ts` (`VendorBinaryAdapterSlots`) and must be paired strictly against the exact target tracker firmware manual before enabling in the field.

---

## 4. Physical 4-Channel MDVR & Media Gateway (`MediaMTX`) Setup

1. Install a WireGuard / OpenVPN cellular router or M2M private APN in each bus so the 4-channel MDVR reaches your VPC safely (never expose MDVR port `554` to the public Internet).
2. Download and run **MediaMTX** (`mediamtx infra/mediamtx.yml`) bound strictly to `127.0.0.1` (`API :9997`, `WebRTC WHEP :8889`, `HLS :8888`).
3. Set in `.env`:
   ```env
   MEDIA_GATEWAY_API_URL=http://127.0.0.1:9997
   MEDIA_GATEWAY_WEBRTC_URL=http://127.0.0.1:8889
   MEDIA_GATEWAY_HLS_URL=http://127.0.0.1:8888
   ```
4. Configure on-demand paths inside `infra/mediamtx.yml` (or push RTMP/RTSP streams from the MDVR to `mdvr-xxx/ch1..ch4`). Keep `sourceOnDemand: yes` so 4G SIM mobile data is consumed ONLY when an authorized user actively opens the 2×2 CCTV view!
5. Register the MDVR inside **Hardware & CCTV** with encrypted credentials, assign it to `BUS-001`, customize Channel 1–4 labels (`Front`, `Cabin`, `Rear`, `Door`), and click **Test Cams**.

---

## 5. Sri Lanka PDPA & Operational Compliance Checklist

- Place clear passenger CCTV notice decals inside every equipped coach (Sri Lanka Personal Data Protection Act No. 9 of 2022).
- Never enable `DEMO` quick login when `DEFAULT_SYSTEM_MODE=real_hardware`.
- Review `CCTV Stream Access Audit Log` regularly (`GET /api/hardware/cctv/access-logs`).

---

## 6. Software Verification vs. Hardware-Dependent Field Tests

### Verified in Software Integration Suite (`npm test`)
- Authenticated GPS ingestion (`HTTP REST`, MQTT payload parser, TCP JSON & `$GPRMC` NMEA decoder) & rejection of unknown/unauthenticated/unassigned IMEIs
- Watchdog timeout state transitions (`connected` -> `signal_weak` -> `offline` retaining last-known coordinates) and clean recovery
- Strict one-to-one vehicle/GPS/MDVR uniqueness enforcement (`409 Conflict` anti-misassociation) and safe replacement audit history
- CCTV authorization RBAC enforcement (`401`/`403`), HMAC stream token expiry, explicit `CAMERA OFFLINE` reporting when gateway/MDVR is offline, and audit logging
- Multi-bus (100+ vehicles) concurrent isolation & Demo vs. Real Hardware isolation

### Requires Physical Bus Hardware Onsite Before Sign-Off
1. Live cellular throughput & latency verification on an installed bus driving A1/E01/hill-country routes with real 4G/5G SIM carrier handoffs.
2. Verification of exact vendor binary GPS protocol CRC/AVL IO IDs (if deploying binary Teltonika/GT06/JT808 instead of JSON/NMEA) against physical unit captures.
3. End-to-end 4-channel simultaneous MDVR H.264/H.265 -> WebRTC video decode test on actual installed cameras and bus 4G tunnel.
