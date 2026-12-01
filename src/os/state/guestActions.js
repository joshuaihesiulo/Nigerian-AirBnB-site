import { writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/client'
import { guestDoc } from '../firebase/refs'
import { StayError, needArgs, finish } from './actionBase'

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
  return finish(batch, guestId)
}
