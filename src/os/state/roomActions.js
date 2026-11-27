import { doc, getDoc, getDocFromCache, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db, auth } from '../firebase/client'
import { roomDoc, roomHistoryCol, staffCol } from '../firebase/refs'
import { canTransition } from '../domain/roomStatus'
import { roleAllows } from '../domain/roles'
import { trackWrite } from './useSyncStatus'

export { roleAllows, allowedTargets, isManagerRole } from '../domain/roles'

export class RoomActionError extends Error {
  constructor(code) {
    super(code)
    this.name = 'RoomActionError'
    this.code = code
  }
}

/**
 * Set a room's status and append a history entry, in one batch (no transaction:
 * transactions fail offline). Each call writes its own auto-id history doc, so
 * concurrent offline edits keep every entry even though status is last-write-wins.
 *
 * opts.from skips reading the current status. The room's existence is still
 * checked against the local cache: if the cache knows the room is gone this throws
 * noRoom; if the cache cannot answer (a miss, typically offline) the write goes
 * ahead, because not being able to check is no reason to refuse.
 *
 * opts.role skips the staff read. The role check is UI-only: firestore.rules do not
 * know which staff member is on the device (PINs are checked client-side), so any
 * enrolled device may write any allowed status. It stops honest mistakes, not abuse.
 *
 * Rejects with RoomActionError('badTransition' | 'notAllowed' | 'noRoom' | 'missingArgs')
 * before writing anything. Otherwise the returned promise resolves only when the
 * server acknowledges; offline it stays pending while the write waits in the local
 * cache, so the UI must not block on it. The commit is tracked by the sync status.
 */
export async function setRoomStatus(hotelId, roomId, nextStatus, staffId, opts = {}) {
  if (!hotelId || !roomId || !staffId) throw new RoomActionError('missingArgs')
  const ref = roomDoc(hotelId, roomId)

  let from = opts.from
  if (from === undefined) {
    const snap = await getDoc(ref)
    if (!snap.exists()) throw new RoomActionError('noRoom')
    from = snap.data().status
  } else {
    let known = null
    try {
      known = await getDocFromCache(ref)
    } catch {
      known = null // cache miss: could not check
    }
    if (known && !known.exists()) throw new RoomActionError('noRoom')
  }
  if (!canTransition(from, nextStatus)) throw new RoomActionError('badTransition')

  let role = opts.role
  if (role === undefined) {
    const s = await getDoc(doc(staffCol(hotelId), staffId))
    role = s.exists() ? s.data().role : null
  }
  if (!roleAllows(role, nextStatus)) throw new RoomActionError('notAllowed')

  const deviceId = opts.deviceId ?? auth.currentUser?.uid ?? null
  const batch = writeBatch(db)
  batch.update(ref, { status: nextStatus, updatedAt: serverTimestamp(), updatedBy: staffId })
  batch.set(doc(roomHistoryCol(hotelId, roomId)), {
    from,
    to: nextStatus,
    staffId,
    at: serverTimestamp(),
    clientAt: Date.now(),
    deviceId,
  })
  await trackWrite(batch.commit())
}
