// Readiness check for the Become-a-host loading screen. Only ever loaded with a
// dynamic import from src/pages/Host.jsx, so Firebase stays out of the guest chunk.
import { onAuthStateChanged } from 'firebase/auth'
import { collectionGroup, getDocs, getDocsFromCache, onSnapshot, query, where } from 'firebase/firestore'
import { auth, db } from './firebase/client'
import { roomsCol } from './firebase/refs'

export const READY_TIMEOUT_MS = 8000
const DEVICE_KEY = 'os.device'

function firstAuthState() {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        unsub()
        resolve(user)
      },
      () => resolve(null),
    )
  })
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
function firstRoomsSnapshot(hotelId) {
  return new Promise((resolve) => {
    let unsub = null
    let done = false
    const finish = () => {
      if (done) return
      done = true
      resolve()
      if (unsub) unsub()
    }
    unsub = onSnapshot(roomsCol(hotelId), finish, finish)
    if (done) unsub()
  })
}

async function check() {
  const user = await firstAuthState()
  if (!user) return
  const hotelId = await findHotelId(user.uid)
  if (!hotelId) return
  await firstRoomsSnapshot(hotelId)
}

/**
 * Resolves when Firebase auth state has resolved and, for a signed-in device with
 * a hotel, the first rooms snapshot has arrived. Never rejects, and never waits
 * longer than `timeoutMs`: after that the OS opens anyway and shows its own status.
 */
export function waitUntilReady({ timeoutMs = READY_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs)
    check()
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer)
        resolve()
      })
  })
}
