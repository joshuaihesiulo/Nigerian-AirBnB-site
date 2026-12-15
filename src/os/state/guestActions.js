import { writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/client'
import { guestDoc } from '../firebase/refs'
import { StayError, needArgs, finish } from './actionBase'
import { addAuditOp } from './auditOps'
import { auditEntry } from '../domain/audit'

/**
 * Save registration details for a guest after check-in ("Complete later" finished).
 * Merges into guests/{id}.fields, so keys the hotel did not touch stay as they were.
 */
export async function saveGuestFields(ctx, guestId, fields) {
  needArgs(ctx)
  if (!guestId) throw new StayError('noGuest')
  const clean = {}
  for (const [key, value] of Object.entries(fields ?? {})) clean[key] = String(value ?? '').trim()
  const batch = writeBatch(db)
  batch.set(
    guestDoc(ctx.hotelId, guestId),
    { fields: clean, updatedAt: serverTimestamp(), updatedBy: ctx.staffId },
    { merge: true },
  )
  // Registration details are personal data: record who changed them, and which fields (never the values).
  addAuditOp(batch, ctx, auditEntry('guest_fields_saved', {
    entity: 'guest', entityId: guestId, summary: { fields: Object.keys(clean).sort().join(',') },
  }))
  return finish(batch, guestId)
}
