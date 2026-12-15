import { auditCol } from '../firebase/refs'
import { newDoc, stamp } from './actionBase'

/** Add one audit entry to an existing batch, so it commits or fails with the action. */
export function addAuditOp(batch, ctx, entry) {
  batch.set(newDoc(auditCol(ctx.hotelId)), { ...entry, ...stamp(ctx) })
}
