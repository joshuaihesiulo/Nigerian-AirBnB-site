import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { roomTypesCol } from '../firebase/refs'
import { reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

const EMPTY = { types: [], loading: true }

/** Live room types for a hotel, sorted by name. Reports to the honest sync status. */
export function useRoomTypes(hotelId) {
  const [value, setValue] = useState(EMPTY)

  useEffect(() => {
    if (!hotelId) {
      setValue({ types: [], loading: false })
      return undefined
    }
    setValue(EMPTY)
    const listenerId = `roomTypes:${hotelId}`
    const unsub = onSnapshot(
      roomTypesCol(hotelId),
      { includeMetadataChanges: true },
      (snap) => {
        const types = snap.docs
          .map((d) => {
            const x = d.data()
            return { id: d.id, name: x.name, rateKobo: x.rateKobo, capacity: x.capacity }
          })
          .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        })
        setValue({ types, loading: false })
      },
      () => {
        reportListenerError(listenerId)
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
