import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { roomsCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

const byNumber = (a, b) =>
  String(a.number).localeCompare(String(b.number), undefined, { numeric: true, sensitivity: 'base' })

function toRoom(d) {
  const x = d.data()
  return {
    id: d.id,
    number: x.number,
    floor: x.floor ?? null,
    typeId: x.typeId ?? null,
    status: x.status,
    updatedAt: x.updatedAt ?? null,
    updatedBy: x.updatedBy ?? null,
  }
}

const EMPTY = { rooms: [], loading: true, fromCache: true, hotelId: null }

// Each subscription gets its own sync-status id, so two boards never erase each other.
let seq = 0

/** Live room list for a hotel, sorted by room number (2, 10, 101). */
export function useRooms(hotelId) {
  const [value, setValue] = useState(EMPTY)
  // Bumped by the browser's 'online' event after a listener error, to resubscribe.
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!hotelId) {
      setValue({ rooms: [], loading: false, fromCache: true, hotelId: null })
      return undefined
    }
    // A retry keeps the rooms already shown; a new hotel starts empty.
    setValue((v) => (v.hotelId === hotelId ? v : { ...EMPTY, hotelId }))
    seq += 1
    const listenerId = `rooms:${hotelId}:${seq}`
    let onOnline = null
    registerListener(listenerId)
    const unsub = onSnapshot(
      roomsCol(hotelId),
      { includeMetadataChanges: true },
      (snap) => {
        const rooms = snap.docs.map(toRoom).sort(byNumber)
        const pendingDocs = snap.docs.filter((d) => d.metadata.hasPendingWrites).length
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs,
        })
        setValue({ rooms, loading: false, fromCache: snap.metadata.fromCache, hotelId })
      },
      (err) => {
        reportListenerError(listenerId, err?.code)
        setValue((v) => ({ ...v, loading: false, fromCache: true }))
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
