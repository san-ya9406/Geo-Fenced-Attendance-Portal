import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Security headers (camera + geolocation stay allowed for this site only)
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
  'Content-Security-Policy': "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'"
};

export default defineConfig({
  plugins: [react()],
  // localhost only. Use `npm run dev:lan` if you really need other devices on your Wi-Fi.
  server: { host: 'localhost', port: 5173, strictPort: false, headers: securityHeaders },
  preview: { host: 'localhost', port: 4173, headers: securityHeaders },
  build: { sourcemap: false } // no source maps in production
});
