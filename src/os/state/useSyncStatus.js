import { useEffect, useState, useSyncExternalStore } from 'react'
import { t } from '../i18n/t'

// Honest sync status. Every live listener in the OS reports its latest snapshot
// metadata here; the hook combines them. "Synced" is only shown when the server
// has answered, nothing is waiting, and no listener is stuck on cached data.

const listeners = new Map() // id -> { fromCache, pendingDocs }
const subscribers = new Set()
let lastSyncedAt = null
let version = 0

function emit() {
  version += 1
  subscribers.forEach((fn) => fn())
}

/**
 * Called by a listener on every snapshot (use includeMetadataChanges).
 * pendingDocs: number of docs in the snapshot with metadata.hasPendingWrites.
 */
export function reportSnapshot(id, { fromCache, hasPendingWrites, pendingDocs = 0 }) {
  // A pending snapshot with no flagged docs is a local delete still waiting: count it as one change.
  const pending = hasPendingWrites ? Math.max(1, pendingDocs) : 0
  listeners.set(id, { fromCache: !!fromCache, pending })
  if (!fromCache && pending === 0) lastSyncedAt = Date.now()
  emit()
}

/** Called when a listener fails (no server answer) so the status turns offline. */
export function reportListenerError(id) {
  const prev = listeners.get(id)
  listeners.set(id, { fromCache: true, pending: prev ? prev.pending : 0 })
  emit()
}

export function dropListener(id) {
  if (listeners.delete(id)) emit()
}

/** Test helper: forget every listener and the last sync time. */
export function resetSyncStore() {
  listeners.clear()
  lastSyncedAt = null
  emit()
}

function subscribe(fn) {
  subscribers.add(fn)
  window.addEventListener('online', fn)
  window.addEventListener('offline', fn)
  return () => {
    subscribers.delete(fn)
    window.removeEventListener('online', fn)
    window.removeEventListener('offline', fn)
  }
}

// The snapshot key changes on any store change or connectivity flip.
const getVersion = () => `${version}:${navigator.onLine}`

function ageLabel(syncedAt, now) {
  const minutes = Math.floor((now - syncedAt) / 60000)
  if (minutes < 1) return t('sync.justNow')
  if (minutes < 60) return t('sync.minutesAgo', { minutes })
  return t('sync.hoursAgo', { hours: Math.floor(minutes / 60) })
}

export function computeSyncStatus(now = Date.now()) {
  let pendingWrites = 0
  let anyFromCache = false
  listeners.forEach((l) => {
    pendingWrites += l.pending
    if (l.fromCache) anyFromCache = true
  })
  const online = navigator.onLine !== false

  if (pendingWrites > 0) {
    const key = pendingWrites === 1 ? 'sync.waitingOne' : 'sync.waitingMany'
    return { state: 'saving', pendingWrites, lastSyncedAt, label: t(key, { count: pendingWrites }) }
  }
  if (!online || anyFromCache || lastSyncedAt === null) {
    return { state: 'offline', pendingWrites, lastSyncedAt, label: t('sync.savedOnPhone') }
  }
  return { state: 'synced', pendingWrites, lastSyncedAt, label: ageLabel(lastSyncedAt, now) }
}

const TICK_MS = 30000

export function useSyncStatus() {
  useSyncExternalStore(subscribe, getVersion, getVersion)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [])
  return computeSyncStatus(Math.max(now, Date.now()))
}
