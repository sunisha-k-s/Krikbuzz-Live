import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy /api and /ws to the Express + WebSocket backend during local development
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5000',
      '/ws': {
        target: 'ws://localhost:5000',
        ws: true,
      },
    },
  },
});
