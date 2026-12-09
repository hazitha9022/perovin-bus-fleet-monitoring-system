import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { Server as SocketIOServer } from 'socket.io';
import {
  createExpressApp,
  initializeRealtimeInfrastructure,
} from './server/index';

export default defineConfig({
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  plugins: [
    react(),
    {
      name: 'bustrack-embedded-backend',
      configureServer(server) {
        const expressApp = createExpressApp();
        server.middlewares.use(expressApp);

        if (server.httpServer) {
          const io = new SocketIOServer(server.httpServer, {
            cors: {
              origin: '*',
              methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
            },
          });
          initializeRealtimeInfrastructure(io);
        }
      },
    },
  ],
  build: {
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand'],
          'vendor-map': ['leaflet', 'react-leaflet'],
          'vendor-charts': ['recharts'],
          'vendor-motion': ['framer-motion', 'lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    watch: {
      ignored: ['**/server/data/**'],
    },
  },
});
