import { doc, getDoc, getDocs, writeBatch } from 'firebase/firestore'
import { db } from '../firebase/client'
import { hotelDoc, roomsCol, roomTypesCol, roomDoc } from '../firebase/refs'
import { trackWrite } from './useSyncStatus'

const MAX_ROOMS = 10

/**
 * Give the practice hotel a few rooms copied from the real one. Writes only under the
 * practice id; the real hotel is read, never written. Idempotent: does nothing when the
 * practice hotel already has rooms. Queues the batch and returns, so it never hangs offline.
 */
export async function seedPractice(realHotelId, practiceId) {
  try {
    const existing = await getDocs(roomsCol(practiceId))
    if (!existing.empty) return
  } catch {
    // unreadable (offline, empty cache): seeding again is safe because ids are the real ids
  }

  let hotel = null
  let types = []
  let rooms = []
  try {
    const snap = await getDoc(hotelDoc(realHotelId))
    hotel = snap.exists() ? snap.data() : null
    types = (await getDocs(roomTypesCol(realHotelId))).docs
    rooms = (await getDocs(roomsCol(realHotelId))).docs
  } catch {
    // could not read the real hotel: the practice hotel is seeded with what we have
  }

  const batch = writeBatch(db)
  batch.set(hotelDoc(practiceId), {
    name: hotel?.name ?? 'Practice hotel',
    settings: hotel?.settings ?? {},
    practice: true,
  })
  for (const d of types) batch.set(doc(roomTypesCol(practiceId), d.id), d.data())
  for (const d of rooms.slice(0, MAX_ROOMS)) {
    const r = d.data()
    batch.set(roomDoc(practiceId, d.id), {
      number: r.number,
      floor: r.floor ?? 0,
      typeId: r.typeId ?? null,
      status: 'vacant_clean',
    })
  }
  trackWrite(batch.commit(), { background: true }).catch(() => {})
}
