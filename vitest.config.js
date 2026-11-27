import process from 'node:process'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    testTimeout: 60000,
    hookTimeout: 120000,
    // Unit tests never touch a real Firebase project; emulator mode supplies demo config.
    env: { VITE_USE_EMULATOR: 'true' },
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}', 'tests/**/*.test.js'],
    // Rules and enrolment tests need the emulators; they run via `npm run test:rules`.
    exclude: process.env.FIRESTORE_EMULATOR_HOST ? [] : ['node_modules/**', 'tests/rules/**'],
  },
})
