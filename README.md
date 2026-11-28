# FleetTrack LK — White-Label Multi-Company Live Bus Tracking System (Sri Lanka)

**FleetTrack LK** is a modern, simple, white-label Multi-Company SaaS Live Bus Tracking System built for Sri Lankan bus operators. **Lanka Ashok Leyland** is the flagship demo tenant (`ashokleyland.fleettrack.lk`), alongside two additional seeded bus companies (*Ruhunu Southern Express* and *Kandyan Hill Country Transit*) to demonstrate automatic per-company white-label theming and strict tenant isolation.

---

## 1. Setup & Deployment Instructions

### Local Development
```bash
# 1. Install dependencies
npm install

# 2. Start the full-stack server (Vite Frontend + Embedded Express REST API + Per-Company Socket.IO Rooms + Sri Lanka GPS Simulator)
npm run dev
```

### Production Build & Standalone Backend
```bash
# Build production assets
npm run build

# Start standalone Node.js + Express + Socket.IO server on port 4000
npm run dev:server
```

---

## 2. PostgreSQL (PostGIS) + Redis Production Architecture

Every tenant table includes `company_id` with row-level isolation, while Redis caches the latest location packet per bus (`HSET company:{company_id}:buses {bus_id} {json}`) and Socket.IO broadcasts strictly to `company:{company_id}` rooms:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE companies (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  subdomain VARCHAR(120) UNIQUE NOT NULL,
  logo_text VARCHAR(8) NOT NULL,
  brand_color VARCHAR(16) NOT NULL DEFAULT '#0284c7',
  plan_id VARCHAR(32) NOT NULL DEFAULT 'standard',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE buses (
  id VARCHAR(64) PRIMARY KEY,
  company_id VARCHAR(64) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  number_plate VARCHAR(32) NOT NULL,
  model VARCHAR(120) NOT NULL,
  imei VARCHAR(32) UNIQUE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'moving',
  speed_kmh SMALLINT NOT NULL DEFAULT 0,
  heading SMALLINT NOT NULL DEFAULT 0,
  engine_on BOOLEAN NOT NULL DEFAULT TRUE,
  last_geom GEOMETRY(Point, 4326),
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_buses_company_status ON buses(company_id, status);
```

### Hardware GPS Tracker Ingestion (`POST /api/gps/ingest`)
Accepts JSON packets from **GT06**, **Concox**, and **Teltonika** trackers and automatically maps `imei → Bus → Company`:
```json
{
  "imei": "359632108410000",
  "lat": 7.2513,
  "lng": 80.3464,
  "speed": 64,
  "heading": 72,
  "ignition": true,
  "timestamp": "2026-11-17T15:00:00Z"
}
```
