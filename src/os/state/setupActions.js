import { writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/client'
import { roomDoc, roomTypesCol } from '../firebase/refs'
import { auditEntry } from '../domain/audit'
import { addAuditOp } from './auditOps'
import { newDoc } from './actionBase'

/**
 * Room-type and room setup, one batch each with its audit entry (rates change what guests pay).
 * They return the commit promise unwrapped: the setup screen passes it to trackWrite itself and
 * keeps "Saved on this phone" until the server answers. Rules allow these writes on owner and
 * founder devices only.
 */
export function addRoomType(ctx, { name, rateKobo, capacity }) {
  const batch = writeBatch(db)
  const ref = newDoc(roomTypesCol(ctx.hotelId))
  batch.set(ref, { name, rateKobo, capacity, createdAt: serverTimestamp(), createdBy: ctx.staffId })
  addAuditOp(
    batch,
    ctx,
    auditEntry('room_type_added', { entity: 'settings', entityId: ref.id, summary: { rateKobo, capacity } }),
  )
  return batch.commit()
}

export function addRoom(ctx, { number, floor, typeId }) {
  const batch = writeBatch(db)
  batch.set(roomDoc(ctx.hotelId, number), {
    number,
    floor,
    typeId,
    status: 'vacant_clean',
    updatedAt: serverTimestamp(),
    updatedBy: ctx.staffId,
  })
  addAuditOp(batch, ctx, auditEntry('room_added', { entity: 'room', entityId: number, roomId: number, summary: { floor, typeId } }))
  return batch.commit()
}
