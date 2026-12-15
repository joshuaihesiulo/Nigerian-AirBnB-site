import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt' so the client never force-reloads the page on an update (that
      // could cut a receptionist off mid-PIN or mid-form). The worker itself still
      // updates on its own: skipWaiting + clientsClaim below, and the next
      // navigation loads the new build.
      registerType: 'prompt',
      // No register script in index.html: only Hotel OS registers the service
      // worker (src/os/pwa.js), so guests never download the precache.
      injectRegister: false,
      workbox: {
        // Required with injectRegister false: the plugin only adds these itself
        // for injectRegister auto/null, and without them a new worker waits forever
        // while the old precached index.html points at deleted chunks.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // App shell: every built JS, CSS and HTML file, plus the icons.
        globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
        navigateFallback: '/index.html',
        // Firebase auth helper pages must reach the network.
        navigateFallbackDenylist: [/^\/__\//],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      manifest: {
        name: 'Solace Hotel OS',
        short_name: 'Hotel OS',
        description: 'Front desk, rooms and housekeeping for your hotel.',
        start_url: '/host/os',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ff385c',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
