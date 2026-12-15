import { useEffect, useMemo, useState } from 'react'
import { onSnapshot, query, where } from 'firebase/firestore'
import { ledgerCol } from '../firebase/refs'
import { paymentStatus } from '../domain/folio'
import { registerListener, reportSnapshot, reportListenerError, dropListener } from './useSyncStatus'

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000
const EMPTY = { raw: [], loading: true, error: null, key: null }
let seq = 0

/**
 * Live ledger entries. Pass { bookingId } for one folio, or { unverified: true } for
 * payments (last 30 days) that are still reported or disputed. Pass { sinceMs } for every
 * entry kind with clientAt at or after that time (Hotel Now, shift close).
 */
export function useLedger(hotelId, opts = {}) {
  const { bookingId = null, unverified = false, sinceMs = null } = opts
  const since = Number.isFinite(sinceMs) ? sinceMs : null
  const key = hotelId ? `${hotelId}|${bookingId || ''}|${unverified ? 'u' : ''}|${since ?? ''}` : null
  const [value, setValue] = useState(EMPTY)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!hotelId || (!bookingId && !unverified && since === null)) {
      setValue({ raw: [], loading: false, error: null, key })
      return undefined
    }
    setValue((v) => (v.key === key ? v : { ...EMPTY, key }))
    seq += 1
    const listenerId = `ledger:${key}:${seq}`
    let onOnline = null
    registerListener(listenerId)
    const q = bookingId
      ? query(ledgerCol(hotelId), where('bookingId', '==', bookingId))
      : since !== null && !unverified
        ? query(ledgerCol(hotelId), where('clientAt', '>=', since))
        : query(
          ledgerCol(hotelId),
          where('kind', 'in', ['payment', 'verification', 'reversal']),
          where('clientAt', '>=', Date.now() - THIRTY_DAYS),
        )
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const raw = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        const pendingDocs = snap.docs.filter((d) => d.metadata.hasPendingWrites).length
        reportSnapshot(listenerId, {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
          pendingDocs,
        })
        setValue({ raw, loading: false, error: null, key })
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
  }, [hotelId, bookingId, unverified, since, key, retry])

  const raw = value.raw
  const entries = useMemo(() => {
    const sorted = [...raw].sort((a, b) => (a.clientAt || 0) - (b.clientAt || 0))
    if (!unverified) return sorted
    return sorted.filter((e) => {
      if (e.kind !== 'payment') return false
      const s = paymentStatus(e, raw)
      return s === 'reported' || s === 'disputed'
    })
  }, [raw, unverified])

  // Until the effect has started the listener for this key, the old value is not this query's answer.
  const current = value.key === key
  return { entries: current ? entries : [], all: current ? raw : [], loading: value.loading || !current, error: current ? value.error : null }
}
