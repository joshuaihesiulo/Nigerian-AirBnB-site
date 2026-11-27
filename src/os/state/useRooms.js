import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { roomsCol } from '../firebase/refs'
import { reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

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

const EMPTY = { rooms: [], loading: true, fromCache: true }

/** Live room list for a hotel, sorted by room number (2, 10, 101). */
export function useRooms(hotelId) {
  const [value, setValue] = useState(EMPTY)

  useEffect(() => {
    if (!hotelId) {
      setValue({ rooms: [], loading: false, fromCache: true })
      return undefined
    }
    setValue(EMPTY)
    const listenerId = `rooms:${hotelId}`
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
        setValue({ rooms, loading: false, fromCache: snap.metadata.fromCache })
      },
      () => {
        reportListenerError(listenerId)
        setValue((v) => ({ ...v, loading: false, fromCache: true }))
      },
    )
    return () => {
      unsub()
      dropListener(listenerId)
    }
  }, [hotelId])

  return value
}
