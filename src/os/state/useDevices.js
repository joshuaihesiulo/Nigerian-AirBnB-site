import { useEffect, useMemo, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { devicesCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

let seq = 0

/** Device labels by uid ({ [uid]: label }), so a booking can say which phone made it. */
export function useDevices(hotelId) {
  const [value, setValue] = useState({ devices: [], loading: true })

  useEffect(() => {
    if (!hotelId) {
      setValue({ devices: [], loading: false })
      return undefined
    }
    seq += 1
    const listenerId = `devices:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      devicesCol(hotelId),
      { includeMetadataChanges: true },
      (snap) => {
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs: 0,
        })
        setValue({ devices: snap.docs.map((d) => ({ id: d.id, ...d.data() })), loading: false })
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

  const labels = useMemo(() => Object.fromEntries(value.devices.map((d) => [d.id, d.label || d.id])), [value.devices])
  const devices = useMemo(
    () =>
      value.devices.map((d) => ({
        id: d.id,
        label: d.label || d.id,
        role: d.role,
        prefix: d.prefix,
        lastSeenMs: d.lastSeenAt && typeof d.lastSeenAt.toMillis === 'function' ? d.lastSeenAt.toMillis() : null,
      })),
    [value.devices],
  )
  return { labels, devices, loading: value.loading }
}
