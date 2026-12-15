// Shared helper for founder scripts. Emulator mode never touches live Firebase.
import { initializeApp, applicationDefault } from 'firebase-admin/app'

export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) out[key] = true
    else { out[key] = next; i++ }
  }
  return out
}

export function initAdmin(emulator) {
  if (emulator) {
    process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099'
    process.env.GCLOUD_PROJECT ||= 'demo-solace'
    initializeApp({ projectId: process.env.GCLOUD_PROJECT })
    return
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON path (never commit it), or pass --emulator.')
    process.exit(1)
  }
  initializeApp({ credential: applicationDefault() })
}
