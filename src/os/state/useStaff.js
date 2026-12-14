import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { staffCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

let seq = 0

/**
 * Live staff list for the management screen: id, name, role and active only. Salt and PIN hash
 * are never copied out of the snapshot. Reports to the honest sync status.
 */
export function useStaff(hotelId) {
  const [value, setValue] = useState({ staff: [], loading: true })

  useEffect(() => {
    if (!hotelId) {
      setValue({ staff: [], loading: false })
      return undefined
    }
    seq += 1
    const listenerId = `staff:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      staffCol(hotelId),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        })
        const staff = snap.docs
          .map((d) => {
            const x = d.data()
            return { id: d.id, name: x.name, role: x.role, active: x.active !== false }
          })
          .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        setValue({ staff, loading: false })
      },
      (err) => {
        reportListenerError(listenerId, err?.code)
        setValue((v) => ({ ...v, loading: false }))
      },
    )
    return () => {
      unsub()
      dropListener(listenerId)
    }
  }, [hotelId])

  return value
}
