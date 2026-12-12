import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The frontend runs on :5173 and forwards /api calls to the backend on :8080.
// For other setups (the end-to-end tests) set PORT and API_URL, e.g. PORT=5180 API_URL=http://localhost:8180
const port = Number(process.env.PORT) || 5173;
const apiUrl = process.env.API_URL || 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  server: {
    port,
    strictPort: Boolean(process.env.PORT),
    // Lets the public Cloudflare Tunnel link (https://….trycloudflare.com) open the app.
    allowedHosts: ['.trycloudflare.com'],
    proxy: { '/api': apiUrl },
  },
});