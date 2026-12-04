import { useEffect, useMemo, useState } from 'react'
import { onSnapshot, query, where } from 'firebase/firestore'
import { auditCol } from '../firebase/refs'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

let seq = 0

/** Live audit entries since a time (ms), newest first. */
export function useAudit(hotelId, { sinceMs = 0 } = {}) {
  const [value, setValue] = useState({ raw: [], loading: true, error: null })

  useEffect(() => {
    if (!hotelId) {
      setValue({ raw: [], loading: false, error: null })
      return undefined
    }
    seq += 1
    const listenerId = `audit:${hotelId}:${seq}`
    registerListener(listenerId)
    const unsub = onSnapshot(
      query(auditCol(hotelId), where('clientAt', '>=', sinceMs)),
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
  }, [hotelId, sinceMs])

  const entries = useMemo(() => [...value.raw].sort((a, b) => (b.clientAt || 0) - (a.clientAt || 0)), [value.raw])
  return { entries, loading: value.loading, error: value.error }
}
