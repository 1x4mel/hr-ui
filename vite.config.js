/// <reference types="vitest" />
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// hr-ui dev server. Port 5174 (trader-ui uses 5173).
// Frappe backend assumed at localhost:8000, Socket.IO at 9000 (bench start).
// In production these are served by nginx on the same origin (proxied), so only dev needs these.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.{test,spec}.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/utils/**', 'src/composables/**'],
    },
  },
  server: {
    port: 5174,
    host: '0.0.0.0',
    // Dev LAN access: allow any host header (e.g. 192.168.x.x). Production
    // is behind nginx on a single origin and does not use this dev server.
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            // Frappe checks Host header to resolve the site in multi-site setups.
            proxyReq.setHeader('Host', process.env.VITE_FRAPPE_SITE || 'erp.local')
          })
        },
      },
      '/socket.io': {
        target: 'http://127.0.0.1:9000',
        changeOrigin: true,
        ws: true,
        secure: false,
      },
      '/assets': { target: 'http://127.0.0.1:8000', changeOrigin: true, secure: false },
      '/files': { target: 'http://127.0.0.1:8000', changeOrigin: true, secure: false },
      '/private': { target: 'http://127.0.0.1:8000', changeOrigin: true, secure: false },
    },
  },
})
