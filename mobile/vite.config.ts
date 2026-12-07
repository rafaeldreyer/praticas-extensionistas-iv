import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  // Server-side configuration only; never bundled into the app.
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api': {
      target: env.API_PROXY_TARGET || 'http://127.0.0.1:8000',
      changeOrigin: true,
    },
  }

  return {
    base: '/mobile/',
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        scope: '/mobile/',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/mobile/',
          name: 'Controle de Frota — Portaria',
          short_name: 'Portaria',
          description: 'Consulta de saídas abertas do Controle de Frota.',
          lang: 'pt-BR',
          start_url: '/mobile/',
          scope: '/mobile/',
          display: 'standalone',
          theme_color: '#142d3b',
          background_color: '#f3f6f7',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
          navigateFallback: '/mobile/index.html',
          navigateFallbackAllowlist: [/^\/mobile(?:\/|$)/],
          navigateFallbackDenylist: [/^\/api(?:\/|$)/],
          // API responses always go to the network, including when offline.
          runtimeCaching: [{
            urlPattern: ({ url }) => /^\/api(?:\/|$)/.test(url.pathname),
            handler: 'NetworkOnly',
            method: 'GET',
          }],
        },
      }),
    ],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
  }
})
