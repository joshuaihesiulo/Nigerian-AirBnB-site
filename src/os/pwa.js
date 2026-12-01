// Registers the Hotel OS service worker (precached app shell) so the OS can cold
// start with no network. Loaded only in production builds, from src/os/index.jsx.
import { registerSW } from 'virtual:pwa-register'

// No reload on update: the new worker takes over by itself (skipWaiting in
// vite.config.js) and the next navigation picks up the new build.
registerSW({ immediate: true })
