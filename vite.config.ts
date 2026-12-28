import { defineConfig } from 'vite';

export default defineConfig({
  base: './Penki-2d-Action/',
  server: {
    allowedHosts: true,
    host: true,
    port: 5173,
    open: false,
  },
});
