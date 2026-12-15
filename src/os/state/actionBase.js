import { getDoc, getDocFromCache, getDocsFromCache, query, where, serverTimestamp, doc } from 'firebase/firestore'
import { bookingsCol, ledgerCol } from '../firebase/refs'
import { trackWrite } from './useSyncStatus'

export class StayError extends Error {
  constructor(code) {
    super(code)
    this.name = 'StayError'
    this.code = code
  }
}

/** Cache first, then the server. null when neither can answer: offline never blocks an action. */
export async function readDoc(ref) {
  try {
    const s = await getDocFromCache(ref)
    if (s.exists()) return s.data()
  } catch { /* cache miss: try the server */ }
  try {
    const s = await getDoc(ref)
    return s.exists() ? s.data() : null
  } catch {
    return null
  }
}

export async function cachedBookings(hotelId) {
  try {
    const snap = await getDocsFromCache(bookingsCol(hotelId))
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  } catch {
    return []
  }
}

export async function cachedLedger(hotelId, bookingId) {
  try {
    const snap = await getDocsFromCache(query(ledgerCol(hotelId), where('bookingId', '==', bookingId)))
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
  } catch {
    return []
  }
}

/** A new auto-id doc in a collection: the id is known before the batch commits. */
export const newDoc = (col) => doc(col)

/** Fields every append-only record carries: who, which device, server and device time. */
export function stamp(ctx) {
  return { staffId: ctx.staffId, deviceId: ctx.deviceId, at: serverTimestamp(), clientAt: Date.now() }
}

export function needArgs(ctx) {
  if (!ctx?.hotelId || !ctx.staffId || !ctx.deviceId) throw new StayError('missingArgs')
}

export const isKobo = (n) => Number.isInteger(n) && n > 0

/** Queue the batch and hand back its id. Callers must not await `committed` to close a form. */
export function finish(batch, id) {
  return { id, committed: trackWrite(batch.commit()) }
}
