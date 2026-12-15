// Readiness check for the Become-a-host loading screen. Only ever loaded with a
// dynamic import from src/pages/Host.jsx, so Firebase stays out of the guest chunk.
import { onAuthStateChanged } from 'firebase/auth'
import { collectionGroup, getDocs, getDocsFromCache, onSnapshot, query, where } from 'firebase/firestore'
import { auth, db } from './firebase/client'
import { roomsCol } from './firebase/refs'

export const READY_TIMEOUT_MS = 8000
const DEVICE_KEY = 'os.device'

// A cancel token: `cancel()` runs every registered cleanup once and marks the
// token so helpers stop starting new work.
function createToken() {
  const cleanups = new Set()
  return {
    cancelled: false,
    onCancel(fn) {
      cleanups.add(fn)
      return () => cleanups.delete(fn)
    },
    cancel() {
      if (this.cancelled) return
      this.cancelled = true
      for (const fn of [...cleanups]) fn()
      cleanups.clear()
    },
  }
}

// Subscribes, resolves with the first value (null on error or cancel) and always
// unsubscribes: on the first event, on an error and when the token is cancelled.
function firstEvent(token, subscribe) {
  return new Promise((resolve) => {
    if (token.cancelled) return resolve(null)
    let unsub = null
    let settled = false
    const stop = () => {
      const u = unsub
      unsub = null
      if (u) u()
    }
    let offCancel = () => {}
    const settle = (value) => {
      if (settled) return
      settled = true
      offCancel()
      resolve(value)
      stop()
    }
    offCancel = token.onCancel(() => settle(null))
    unsub = subscribe(
      (value) => settle(value),
      () => settle(null),
    )
    // The callback may have fired before subscribe returned the unsubscribe.
    if (settled) stop()
  })
}

function firstAuthState(token) {
  return firstEvent(token, (next, error) => onAuthStateChanged(auth, next, error))
}

function rememberedHotel(uid) {
  try {
    const d = JSON.parse(localStorage.getItem(DEVICE_KEY))
    return d?.uid === uid ? d.hotelId : null
  } catch {
    return null
  }
}

// Same lookup as SessionContext: server first, then the local cache.
async function findHotelId(uid) {
  const q = query(collectionGroup(db, 'devices'), where('uid', '==', uid))
  let snap
  try {
    snap = await getDocs(q)
  } catch {
    try {
      snap = await getDocsFromCache(q)
    } catch {
      snap = null
    }
  }
  if (snap && !snap.empty) return snap.docs[0].ref.parent.parent.id
  return rememberedHotel(uid)
}

// Resolves on the first rooms snapshot (server or cache) or on a listener error.
function firstRoomsSnapshot(token, hotelId) {
  return firstEvent(token, (next, error) => onSnapshot(roomsCol(hotelId), next, error))
}

async function check(token) {
  const user = await firstAuthState(token)
  if (token.cancelled || !user) return
  const hotelId = await findHotelId(user.uid)
  if (token.cancelled || !hotelId) return
  await firstRoomsSnapshot(token, hotelId)
}

/**
 * Resolves when Firebase auth state has resolved and, for a signed-in device with
 * a hotel, the first rooms snapshot has arrived. Never rejects, and never waits
 * longer than `timeoutMs`: after that the OS opens anyway and shows its own status.
 */
export function waitUntilReady({ timeoutMs = READY_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const token = createToken()
    const finish = () => {
      clearTimeout(timer)
      // Stop every listener and the rest of the chain, whichever way we got here.
      token.cancel()
      resolve()
    }
    const timer = setTimeout(finish, timeoutMs)
    check(token)
      .catch(() => {})
      .finally(finish)
  })
}
