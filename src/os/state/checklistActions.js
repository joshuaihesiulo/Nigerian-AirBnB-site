import { writeBatch, serverTimestamp, doc } from 'firebase/firestore'
import { db } from '../firebase/client'
import { checklistCol, paperChecksCol } from '../firebase/refs'
import { CHECKLIST_ITEMS } from '../domain/checklist'
import { auditEntry } from '../domain/audit'
import { StayError, needArgs, finish } from './actionBase'
import { addAuditOp } from './auditOps'

export { StayError }

const isCount = (n) => Number.isInteger(n) && n >= 0

/** Tick or untick a manual checklist item. One merge write and its audit entry in one batch. */
export async function setChecklistItem(ctx, key, done) {
  needArgs(ctx)
  if (!CHECKLIST_ITEMS.some((i) => i.key === key && !i.auto)) throw new StayError('badItem')
  const flag = Boolean(done)
  const batch = writeBatch(db)
  batch.set(doc(checklistCol(ctx.hotelId), key), { done: flag, staffId: ctx.staffId, at: serverTimestamp() }, { merge: true })
  addAuditOp(batch, ctx, auditEntry('checklist_set', { entity: 'checklist', entityId: key, summary: { done: flag } }))
  return finish(batch, key)
}

/**
 * Save the day's paper-versus-system check. The screen computes the system numbers from the
 * data it holds. Amounts must be whole non-negative numbers, otherwise nothing is written.
 * The note is stored on the check but kept out of the audit summary.
 */
export async function savePaperCheck(ctx, { day, paperGuests, paperCashKobo, systemGuests = 0, systemCashKobo = 0, note = '' }) {
  needArgs(ctx)
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new StayError('badDay')
  if (![paperGuests, paperCashKobo, systemGuests, systemCashKobo].every(isCount)) throw new StayError('badAmount')
  const batch = writeBatch(db)
  batch.set(doc(paperChecksCol(ctx.hotelId), day), {
    day,
    paperGuests,
    paperCashKobo,
    systemGuests,
    systemCashKobo,
    note: String(note ?? '').slice(0, 500),
    staffId: ctx.staffId,
    at: serverTimestamp(),
  })
  addAuditOp(batch, ctx, auditEntry('paper_check_saved', {
    entity: 'checklist',
    entityId: day,
    summary: { paperGuests, paperCashKobo, systemGuests, systemCashKobo },
  }))
  return finish(batch, day)
}
