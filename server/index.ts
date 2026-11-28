import http from 'node:http';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { Server as SocketIOServer } from 'socket.io';
import { apiRouter } from './routes/api';
import { securityHeaders } from './middleware/rateLimit';
import { decodeToken } from './middleware/auth';
import { hardwareRepo } from './db/hardwareStore';
import { fleetSimulator } from './simulator/gpsSimulator';
import { realTelemetryProcessor } from './integrations/gps/telemetryProcessor';
import { gpsAdapterManager } from './integrations/gps/adapters/adapterManager';

const PORT = Number(process.env.PORT) || 4000;
const MONGODB_URI = process.env.MONGODB_URI || '';

export function createExpressApp() {
  const app = express();
  app.use(securityHeaders);
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiRouter);
  return app;
}

export function initializeRealtimeInfrastructure(io: SocketIOServer): void {
  fleetSimulator.setShouldEmitPredicate(() => hardwareRepo.getMode() === 'demo');

  io.on('connection', (socket) => {
    const rawToken = socket.handshake.auth?.token as string | undefined;
    const decoded = rawToken ? decodeToken(rawToken) : null;

    if (decoded) {
      socket.join('fleet:real');
      if (hardwareRepo.getMode() === 'demo') {
        socket.join('fleet:demo');
      }
      socket.emit('real:hardware:snapshot', {
        mode: hardwareRepo.getMode(),
        vehicles: hardwareRepo.listVehicles(),
        summary: hardwareRepo.getOverviewCounts(),
      });
    } else if (hardwareRepo.getMode() === 'demo') {
      socket.join('fleet:demo');
    } else {
      socket.emit('auth:required', {
        error: 'Authentication required to stream Real Hardware telemetry.',
      });
      socket.disconnect(true);
    }
  });

  fleetSimulator.attachSocketServer(io);
  fleetSimulator.start(Number(process.env.SIMULATOR_INTERVAL_MS) || 2400);

  realTelemetryProcessor.attachSocketServer(io);
  realTelemetryProcessor.startWatchdog(10_000);
  gpsAdapterManager.startAll();
}

async function startStandaloneServer() {
  const app = createExpressApp();
  const httpServer = http.createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.CORS_ORIGIN || '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    },
  });

  if (MONGODB_URI) {
    try {
      await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 2500 });
      console.log('[PEROVIN DB] Connected to MongoDB.');
    } catch {
      console.log(
        '[PEROVIN DB] MongoDB daemon unreachable — using persisted JSON hardware store fallback.'
      );
    }
  }

  initializeRealtimeInfrastructure(io);

  httpServer.listen(PORT, () => {
    console.log(
      `[PEROVIN Server] API + Socket.IO + Hardware Adapters listening on http://localhost:${PORT} (mode: ${hardwareRepo.getMode()})`
    );
  });
}

// Run standalone if invoked directly
if (process.argv[1] && process.argv[1].includes('server/index')) {
  void startStandaloneServer();
}
