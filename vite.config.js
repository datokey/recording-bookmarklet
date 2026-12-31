import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleApiRequest } from './backend/router.js';

function apiMiddlewarePlugin() {
  return {
    name: 'ticket-prep-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next();
        handleApiRequest(req, res).catch((err) => {
          console.error('[vite-api] kesalahan tak terduga:', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: 'Terjadi kesalahan pada server.' }));
          } else if (!res.writableEnded) {
            res.end();
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), apiMiddlewarePlugin()],
  server: {
    port: 5173,
    open: false,
  },
});
