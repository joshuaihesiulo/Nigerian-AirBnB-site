import { useEffect, useRef, useState } from 'react'
import { setDoc, increment, onSnapshot, query, where } from 'firebase/firestore'
import { metricsDoc, metricsCol } from '../firebase/refs'
import { lagosToday } from '../domain/dates'
import { isPracticeId } from '../domain/practice'
import {
  trackWrite,
  useSyncStatus,
  registerListener,
  reportSnapshot,
  reportListenerError,
  dropListener,
} from './useSyncStatus'

const MAX_CHECKIN_MS = 30 * 60000
const MIN_SPELL_MS = 5000

// Counters only: never a staff id (anti-surveillance), and a failure is never shown.
function bump(hotelId, deviceId, counters) {
  if (!hotelId || !deviceId || isPracticeId(hotelId)) return Promise.resolve()
  const day = lagosToday()
  const data = { day, deviceId }
  for (const [k, v] of Object.entries(counters)) data[k] = increment(v)
  try {
    // Background: a pilot counter is not one of the user's changes waiting to send.
    const write = setDoc(metricsDoc(hotelId, `${day}__${deviceId}`), data, { merge: true })
    return Promise.resolve(trackWrite(write, { background: true })).then(
      () => undefined,
      () => undefined,
    )
  } catch {
    return Promise.resolve()
  }
}

/** One check-in took `ms` from opening the sheet to queueing it. */
export function recordCheckInTiming(hotelId, deviceId, ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0 || ms > MAX_CHECKIN_MS) return Promise.resolve()
  return bump(hotelId, deviceId, { checkIns: 1, checkInMsTotal: ms })
}

export function recordHotelNowOpen(hotelId, deviceId) {
  return bump(hotelId, deviceId, { hotelNowOpens: 1 })
}

/**
 * While enabled, counts spells of 5 s or more spent offline (when the spell ends).
 * Uses real connectivity, so a write queued while offline does not end the spell.
 */
export function useOfflineMetrics(hotelId, deviceId, enabled) {
  const { offline } = useSyncStatus()
  const since = useRef(null)

  useEffect(() => {
    if (!enabled) {
      since.current = null
      return
    }
    if (offline) {
      if (since.current === null) since.current = Date.now()
      return
    }
    if (since.current !== null) {
      const ms = Date.now() - since.current
      since.current = null
      if (ms >= MIN_SPELL_MS) bump(hotelId, deviceId, { offlineSpells: 1, offlineMs: ms })
    }
  }, [offline, enabled, hotelId, deviceId])
}

let seq = 0

/** Live metrics docs from a Lagos day (YYYY-MM-DD) onward. */
export function useMetrics(hotelId, fromDay) {
  const [value, setValue] = useState({ docs: [], loading: true, error: null })

  useEffect(() => {
    if (!hotelId) {
      setValue({ docs: [], loading: false, error: null })
      return undefined
    }
    seq += 1
    const listenerId = `metrics:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      query(metricsCol(hotelId), where('day', '>=', fromDay)),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        })
        setValue({ docs: snap.docs.map((d) => ({ id: d.id, ...d.data() })), loading: false, error: null })
      },
      (err) => {
        reportListenerError(listenerId, err?.code)
        setValue((v) => ({ ...v, loading: false, error: err?.code || 'error' }))
      },
    )
    return () => {
      unsub()
      dropListener(listenerId)
    }
  }, [hotelId, fromDay])

  return value
}
