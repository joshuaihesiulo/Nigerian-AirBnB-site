import { useEffect, useState } from 'react'
import { onSnapshot, query, where } from 'firebase/firestore'
import { bookingsCol } from '../firebase/refs'
import { addDays, lagosToday } from '../domain/dates'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

const byArrival = (a, b) => String(a.arrival).localeCompare(String(b.arrival)) || String(a.id).localeCompare(String(b.id))

const EMPTY = { bookings: [], loading: true, error: null, hotelId: null }
let seq = 0

/** Live bookings whose departure is within the last 90 days or later, sorted by arrival. */
export function useBookings(hotelId) {
  const [value, setValue] = useState(EMPTY)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!hotelId) {
      setValue({ bookings: [], loading: false, error: null, hotelId: null })
      return undefined
    }
    setValue((v) => (v.hotelId === hotelId ? v : { ...EMPTY, hotelId }))
    seq += 1
    const listenerId = `bookings:${hotelId}:${seq}`
    let onOnline = null
    registerListener(listenerId)
    const q = query(bookingsCol(hotelId), where('departure', '>=', addDays(lagosToday(), -90)))
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const bookings = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byArrival)
        const pendingDocs = snap.docs.filter((d) => d.metadata.hasPendingWrites).length
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs,
        })
        setValue({ bookings, loading: false, error: null, hotelId })
      },
      (err) => {
        reportListenerError(listenerId, err?.code)
        setValue((v) => ({ ...v, loading: false, error: err?.code || 'error' }))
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

  return { bookings: value.bookings, loading: value.loading, error: value.error }
}
