import { useEffect, useMemo, useState } from 'react'
import { onSnapshot, query, where } from 'firebase/firestore'
import { shiftsCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

let seq = 0
const RECENT = 20

/** This device's shifts, live: the open one (or null) and the last closed ones, newest first. */
export function useShifts(hotelId, deviceId) {
  const [value, setValue] = useState({ raw: [], loading: true, error: null })

  useEffect(() => {
    if (!hotelId || !deviceId) {
      setValue({ raw: [], loading: false, error: null })
      return undefined
    }
    seq += 1
    const listenerId = `shifts:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      query(shiftsCol(hotelId), where('deviceId', '==', deviceId)),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        })
        setValue({ raw: snap.docs.map((d) => ({ id: d.id, ...d.data() })), loading: false, error: null })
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
  }, [hotelId, deviceId])

  return useMemo(() => {
    const open = value.raw.filter((s) => s.status === 'open').sort((a, b) => b.openedAt - a.openedAt)
    const recent = value.raw
      .filter((s) => s.status === 'closed')
      .sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0))
      .slice(0, RECENT)
    return { openShift: open[0] ?? null, recent, loading: value.loading, error: value.error }
  }, [value])
}
