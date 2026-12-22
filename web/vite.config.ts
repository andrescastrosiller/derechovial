import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  // En desarrollo, /api y /mcp van al servidor local (cd server; npm run dev)
  server: { proxy: { "/api": "http://localhost:3000", "/mcp": "http://localhost:3000" } },
  base: './',
  plugins: [
    react(),
    VitePWA({
      // En la app Android los archivos ya vienen dentro del APK: sin service worker.
      disable: mode.startsWith('android'),
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'DerechoVial',
        short_name: 'DerechoVial',
        description: 'Qué dice el Reglamento de Tránsito de la CDMX en cada momento de tu viaje.',
        lang: 'es-MX',
        theme_color: '#0f2a4a',
        background_color: '#0f2a4a',
        display: 'standalone',
        start_url: './',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg}'], navigateFallbackDenylist: [/^\/api\//, /^\/mcp/] },
    }),
  ],
}))
