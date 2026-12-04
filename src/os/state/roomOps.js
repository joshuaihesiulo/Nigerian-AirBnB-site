import { doc, serverTimestamp } from 'firebase/firestore'
import { roomDoc, roomHistoryCol } from '../firebase/refs'
import { addAuditOp } from './auditOps'
import { auditEntry } from '../domain/audit'

/**
 * Add the room status update and its history entry to a batch. Shared by
 * setRoomStatus and the stay actions so the two never drift apart.
 * Each call writes its own auto-id history doc, so concurrent offline edits
 * keep every entry even though the status itself is last-write-wins.
 * audit: true adds a room_status audit entry. Only a standalone status change asks for it;
 * stay actions already record one audit entry for the whole action.
 */
export function addRoomStatusOps(batch, { hotelId, roomId, from, to, staffId, deviceId, audit = false }) {
  batch.update(roomDoc(hotelId, roomId), { status: to, updatedAt: serverTimestamp(), updatedBy: staffId })
  batch.set(doc(roomHistoryCol(hotelId, roomId)), {
    from,
    to,
    staffId,
    at: serverTimestamp(),
    clientAt: Date.now(),
    deviceId,
  })
  if (audit) {
    addAuditOp(batch, { hotelId, staffId, deviceId }, auditEntry('room_status', {
      entity: 'room', entityId: roomId, roomId, summary: { from, to },
    }))
  }
}
