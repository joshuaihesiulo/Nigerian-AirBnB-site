import { useEffect, useMemo, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { hotelDoc } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'
import { DEFAULT_SETTINGS, mergeSettings } from '../domain/settings'

export { DEFAULT_SETTINGS }

const EMPTY = { hotel: null, loading: true, hotelId: null }

// Each subscription gets its own sync-status id, so two screens never erase each other.
let seq = 0

/** Live hotel doc plus settings (defaults deep-merged with the hotel's own). */
export function useHotel(hotelId) {
  const [value, setValue] = useState(EMPTY)
  // Bumped by the browser's 'online' event after a listener error, to resubscribe.
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!hotelId) {
      setValue({ hotel: null, loading: false, hotelId: null })
      return undefined
    }
    setValue((v) => (v.hotelId === hotelId ? v : { ...EMPTY, hotelId }))
    seq += 1
    const listenerId = `hotel:${hotelId}:${seq}`
    let onOnline = null
    registerListener(listenerId)
    const unsub = onSnapshot(
      hotelDoc(hotelId),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: snap.metadata.hasPendingWrites ? 1 : 0,
        })
        const hotel = snap.exists() ? { id: snap.id, ...snap.data() } : null
        setValue({ hotel, loading: false, hotelId })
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

  const settings = useMemo(() => mergeSettings(value.hotel?.settings), [value.hotel])
  return { hotel: value.hotel, settings, loading: value.loading }
}
