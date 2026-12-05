import { writeBatch, getDocsFromCache, query, where } from 'firebase/firestore'
import { db } from '../firebase/client'
import { shiftsCol, shiftDoc } from '../firebase/refs'
import { shiftTotals, expectedCashKobo } from '../domain/summary'
import { auditEntry } from '../domain/audit'
import { StayError, needArgs, newDoc, finish } from './actionBase'
import { addAuditOp } from './auditOps'
import { checkStaffPin } from './pinCheck'
import { baseHotelId } from '../domain/practice'

export { StayError }

const isCount = (n) => Number.isInteger(n) && n >= 0

/** This device's open shift from the local cache; null when none or when the cache cannot answer. */
async function cachedOpenShift(ctx) {
  try {
    const snap = await getDocsFromCache(
      query(shiftsCol(ctx.hotelId), where('deviceId', '==', ctx.deviceId), where('status', '==', 'open')),
    )
    return snap.docs.length > 0
  } catch {
    return false
  }
}

/** Start a till shift on this device with the cash float counted into the drawer. */
export async function openShift(ctx, { openingCashKobo }) {
  needArgs(ctx)
  if (!isCount(openingCashKobo)) throw new StayError('badAmount')
  if (await cachedOpenShift(ctx)) throw new StayError('shiftAlreadyOpen')

  const batch = writeBatch(db)
  const ref = newDoc(shiftsCol(ctx.hotelId))
  batch.set(ref, {
    status: 'open',
    openedBy: ctx.staffId,
    openedAt: Date.now(),
    openingCashKobo,
    deviceId: ctx.deviceId,
  })
  addAuditOp(batch, ctx, auditEntry('shift_opened', {
    entity: 'shift', entityId: ref.id, summary: { openingCashKobo },
  }))
  return finish(batch, ref.id)
}

/**
 * Close the shift: PIN sign-off by the closing staff member, totals from the entries the
 * screen already holds (never a fresh read, so it works offline). One batch with its audit entry.
 */
export async function closeShift(ctx, shift, { countedCashKobo, entries, pin }) {
  needArgs(ctx)
  if (!shift || shift.status !== 'open') throw new StayError('notOpen')
  if (!isCount(countedCashKobo)) throw new StayError('badAmount')
  // Staff live only in the real hotel: in practice the PIN is still checked against them.
  const check = await checkStaffPin(baseHotelId(ctx.hotelId), ctx.staffId, pin)
  if (!check.ok) throw new StayError(check.reason === 'locked' ? 'pinLocked' : 'wrongPin')

  const closedAt = Date.now()
  const { unverifiedIds, ...totals } = shiftTotals(entries ?? [], {
    deviceId: shift.deviceId,
    fromMs: shift.openedAt,
    toMs: closedAt,
  })
  const expected = expectedCashKobo(shift.openingCashKobo, totals)

  const batch = writeBatch(db)
  batch.update(shiftDoc(ctx.hotelId, shift.id), {
    status: 'closed',
    closedAt,
    countedCashKobo,
    expectedCashKobo: expected,
    totals,
    unverifiedCount: unverifiedIds.length,
    signedOffBy: ctx.staffId,
  })
  addAuditOp(batch, ctx, auditEntry('shift_closed', {
    entity: 'shift', entityId: shift.id, summary: { countedCashKobo, expectedCashKobo: expected },
  }))
  return finish(batch, shift.id)
}
