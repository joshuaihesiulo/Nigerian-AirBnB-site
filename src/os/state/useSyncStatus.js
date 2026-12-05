import { useEffect, useState, useSyncExternalStore } from 'react'
import { waitForPendingWrites } from 'firebase/firestore'
import { t } from '../i18n/t'

// Honest sync status. Every live listener in the OS reports its latest snapshot
// metadata here, and writes no listener covers are tracked by their promises.
// "Synced" is only shown when at least one live listener has heard from the
// server, every listener has, nothing is waiting, and Firestore has confirmed
// that no write queued earlier (before a reload, or under a dropped listener)
// is still unsent.

const listeners = new Map() // id -> { fromCache, pending, denied }
const subscribers = new Set()
let lastSyncedAt = null
let inFlight = 0
let unconfirmed = false
let watchDb = null
let watchToken = 0
let sessionEpoch = 0
let version = 0

function emit() {
  version += 1
  subscribers.forEach((fn) => fn())
}

// Mark the write queue unconfirmed until Firestore says every queued write reached
// the server. A newer arm (or a session reset) makes an older answer irrelevant.
const WATCH_RETRY_MS = 5000

function armWatch() {
  // Always mark unconfirmed: a dropped listener's writes are still queued. With no
  // session watch yet, startSyncWatch arms a fresh check when the session is ready.
  unconfirmed = true
  if (!watchDb) return
  const token = ++watchToken
  const db = watchDb
  waitForPendingWrites(db).then(
    () => {
      if (token !== watchToken) return
      unconfirmed = false
      emit()
    },
    () => {
      // Rejected (user changed or Firestore terminated): stay unconfirmed and ask
      // again later. A session reset or newer arm changes the token and stops this.
      setTimeout(() => {
        if (token === watchToken && watchDb === db) armWatch()
      }, WATCH_RETRY_MS)
    },
  )
}

/**
 * Called once when the session is ready. Covers writes that were queued before a
 * reload: until Firestore confirms them, the status never claims "Synced".
 */
export function startSyncWatch(db) {
  watchDb = db
  armWatch()
  emit()
}

/** Called synchronously when a subscription starts, before its first snapshot. */
export function registerListener(id) {
  listeners.set(id, { fromCache: true, pending: 0, denied: false })
  emit()
}

/**
 * Called by a listener on every snapshot (use includeMetadataChanges).
 * pendingDocs: number of docs in the snapshot with metadata.hasPendingWrites.
 */
export function reportSnapshot(id, { fromCache, hasPendingWrites, pendingDocs = 0 }) {
  // A pending snapshot with no flagged docs is a local delete still waiting: count it as one change.
  const pending = hasPendingWrites ? Math.max(1, pendingDocs) : 0
  listeners.set(id, { fromCache: !!fromCache, pending, denied: false })
  if (!fromCache && pending === 0) lastSyncedAt = Date.now()
  emit()
}

/**
 * Called when a listener fails. permission-denied means this device cannot read
 * the hotel at all; anything else keeps the listener counted as offline.
 */
export function reportListenerError(id, code) {
  const prev = listeners.get(id)
  listeners.set(id, {
    fromCache: true,
    pending: prev ? prev.pending : 0,
    denied: code === 'permission-denied',
  })
  emit()
}

/**
 * Forget a listener. If it still had writes waiting, those writes are not lost:
 * the queue stays unconfirmed until Firestore confirms it.
 */
export function dropListener(id) {
  const prev = listeners.get(id)
  if (!prev) return
  listeners.delete(id)
  if (prev.pending > 0) armWatch()
  emit()
}

/**
 * Track a write no listener covers (ledger, history, staff). With the persistent
 * cache, setDoc and batch.commit promises resolve only on server acknowledgement.
 * Returns the same promise.
 *
 * { background: true } is for fire-and-forget device writes the user did not make
 * (heartbeat, pilot counters, practice seed): they still pass through here, but are
 * not shown as the user's changes waiting, so the status bar stays honest.
 */
export function trackWrite(promise, { background = false } = {}) {
  if (background) return promise
  inFlight += 1
  const epoch = sessionEpoch
  emit()
  const done = () => {
    // A write from an earlier session (e.g. before a revoke) was already forgotten.
    if (epoch !== sessionEpoch) return
    inFlight = Math.max(0, inFlight - 1)
    emit()
  }
  Promise.resolve(promise).then(done, done)
  return promise
}

/** Sign-out, revoke or hotel change: forget the listeners, sync time and watch. */
export function resetSyncSession() {
  listeners.clear()
  lastSyncedAt = null
  // Writes of a terminated session may never settle; do not carry them over.
  inFlight = 0
  sessionEpoch += 1
  unconfirmed = false
  watchDb = null
  watchToken += 1
  emit()
}

/** Test helper: forget everything, including in-flight writes. */
export function resetSyncStore() {
  inFlight = 0
  resetSyncSession()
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
  let listenerPending = 0
  let anyFromCache = false
  let anyDenied = false
  listeners.forEach((l) => {
    listenerPending += l.pending
    if (l.fromCache) anyFromCache = true
    if (l.denied) anyDenied = true
  })
  // A tracked write may also show up as a pending doc in a listener: take the larger, not the sum.
  const pendingWrites = Math.max(listenerPending, inFlight)
  const online = navigator.onLine !== false
  // Real connectivity, independent of pending writes: no network, no live listener, a
  // listener still answering from the cache, or the server never heard from.
  const offline = !online || listeners.size === 0 || anyFromCache || lastSyncedAt === null
  const base = { pendingWrites, lastSyncedAt, offline }

  if (anyDenied) {
    const label =
      pendingWrites > 0 ? t('sync.noAccessWaiting', { count: pendingWrites }) : t('sync.noAccess')
    return { ...base, state: 'error', label }
  }
  if (pendingWrites > 0) {
    const key = pendingWrites === 1 ? 'sync.waitingOne' : 'sync.waitingMany'
    return { ...base, state: 'saving', label: t(key, { count: pendingWrites }) }
  }
  if (unconfirmed) return { ...base, state: 'saving', label: t('sync.savedOnPhone') }
  if (offline) {
    return { ...base, state: 'offline', label: t('sync.savedOnPhone') }
  }
  return { ...base, state: 'synced', label: ageLabel(lastSyncedAt, now) }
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
