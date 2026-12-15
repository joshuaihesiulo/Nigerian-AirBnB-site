import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { roomTypesCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

const EMPTY = { types: [], loading: true, hotelId: null }

// Each subscription gets its own sync-status id, so two screens never erase each other.
let seq = 0

/** Live room types for a hotel, sorted by name. Reports to the honest sync status. */
export function useRoomTypes(hotelId) {
  const [value, setValue] = useState(EMPTY)
  // Bumped by the browser's 'online' event after a listener error, to resubscribe.
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!hotelId) {
      setValue({ types: [], loading: false, hotelId: null })
      return undefined
    }
    // A retry keeps the types already shown; a new hotel starts empty.
    setValue((v) => (v.hotelId === hotelId ? v : { ...EMPTY, hotelId }))
    seq += 1
    const listenerId = `roomTypes:${hotelId}:${seq}`
    let onOnline = null
    registerListener(listenerId)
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
        setValue({ types, loading: false, hotelId })
      },
      (err) => {
        reportListenerError(listenerId, err?.code)
        setValue((v) => ({ ...v, loading: false }))
        if (!onOnline) {
          onOnline = () => setRetry((n) => n + 1)
          window.addEventListener('online', onOnline)
        }
      },
    )
    return () => {
      unsub()
      if (onOnline) window.removeEventListener('online', onOnline)
      dropListener(listenerId)
    }
  }, [hotelId, retry])

  return value
}
