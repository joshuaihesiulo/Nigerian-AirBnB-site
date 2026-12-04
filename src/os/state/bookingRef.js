import { getDoc, getDocFromCache, getDocs, getDocsFromCache } from 'firebase/firestore'
import { auth } from '../firebase/client'
import { bookingsCol, devicesDoc } from '../firebase/refs'
import { nextBookingRef, reconcileCounter } from '../domain/bookingRef'
import { isPracticeId } from '../domain/practice'

const DEVICE_KEY = 'os.device'
const FALLBACK_PREFIX = 'XX'

function lsGet(key) {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function lsSet(key, value) {
  try { window.localStorage.setItem(key, value) } catch { /* blocked storage: cached refs still guide the counter */ }
}

async function devicePrefix(hotelId) {
  // Practice refs are plainly different (TR-0001) and never touch the device doc.
  if (isPracticeId(hotelId)) return 'TR'
  const uid = auth.currentUser?.uid
  if (uid) {
    const ref = devicesDoc(hotelId, uid)
    for (const read of [getDocFromCache, getDoc]) {
      try {
        const snap = await read(ref)
        const p = snap.exists() ? snap.data().prefix : null
        if (p) return p
      } catch { /* try the next source */ }
    }
  }
  try {
    const remembered = JSON.parse(lsGet(DEVICE_KEY) || 'null')
    if (remembered?.prefix) return remembered.prefix
  } catch { /* ignore a corrupt record */ }
  return FALLBACK_PREFIX
}

async function cachedRefs(hotelId) {
  const col = bookingsCol(hotelId)
  let snap
  try {
    snap = await getDocsFromCache(col)
  } catch {
    try { snap = await getDocs(col) } catch { return [] }
  }
  return snap.docs.map((d) => d.data().ref ?? d.id).filter((r) => typeof r === 'string')
}

/** Next booking reference for this device. Works offline: cache and localStorage only. */
export async function nextRef(hotelId) {
  const prefix = await devicePrefix(hotelId)
  const counterKey = `os.refCounter.${hotelId}`
  const stored = Number.parseInt(lsGet(counterKey) || '1', 10)
  const refs = await cachedRefs(hotelId)
  const start = reconcileCounter(prefix, refs, Number.isFinite(stored) ? stored : 1)
  const { ref, counter } = nextBookingRef(prefix, start)
  lsSet(counterKey, String(counter))
  return ref
}
