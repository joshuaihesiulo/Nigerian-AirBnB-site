import { doc, serverTimestamp } from 'firebase/firestore'
import { roomDoc, roomHistoryCol } from '../firebase/refs'

/**
 * Add the room status update and its history entry to a batch. Shared by
 * setRoomStatus and the stay actions so the two never drift apart.
 * Each call writes its own auto-id history doc, so concurrent offline edits
 * keep every entry even though the status itself is last-write-wins.
 */
export function addRoomStatusOps(batch, { hotelId, roomId, from, to, staffId, deviceId }) {
  batch.update(roomDoc(hotelId, roomId), { status: to, updatedAt: serverTimestamp(), updatedBy: staffId })
  batch.set(doc(roomHistoryCol(hotelId, roomId)), {
    from,
    to,
    staffId,
    at: serverTimestamp(),
    clientAt: Date.now(),
    deviceId,
  })
}
