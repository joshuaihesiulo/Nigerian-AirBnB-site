import { useEffect, useState } from 'react'
import { onSnapshot, query, where } from 'firebase/firestore'
import { shiftsCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

let seq = 0

/** Every device's shifts closed since `sinceMs`, live. Open shifts have no closedAt so are never returned. */
export function useClosedShifts(hotelId, sinceMs) {
  const [value, setValue] = useState({ shifts: [], loading: true, error: null })

  useEffect(() => {
    if (!hotelId) {
      setValue({ shifts: [], loading: false, error: null })
      return undefined
    }
    seq += 1
    const listenerId = `closedShifts:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      query(shiftsCol(hotelId), where('closedAt', '>=', sinceMs)),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        })
        setValue({ shifts: snap.docs.map((d) => ({ id: d.id, ...d.data() })), loading: false, error: null })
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
  }, [hotelId, sinceMs])

  return value
}
