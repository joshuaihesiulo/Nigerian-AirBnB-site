import { writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/client'
import { staffCol, staffDoc } from '../firebase/refs'
import { auditEntry } from '../domain/audit'
import { hashPin } from '../domain/pin'
import { validatePin, canDeactivate, STAFF_ROLES } from '../domain/staffRules'
import { addAuditOp } from './auditOps'
import { isManagerRole } from '../domain/roles'
import { StayError, newDoc, needArgs, finish } from './actionBase'

/**
 * Staff management, one batch each with its audit entry. Rules allow these writes on owner and
 * founder devices only (the screen checks first). A PIN is hashed here and never stored, logged
 * or audited; audit summaries hold the role at most. Audit entity is 'settings' because the rules
 * do not list a staff entity.
 */
const newSalt = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const OWNER_LEVEL = ['owner', 'founder']

/**
 * Who may do what is a UI rule: the server only knows the device role, never which staff member
 * is using a shared device (see the rules file). `ctx.role` is the role of the staff member who
 * unlocked the device. Managers may manage non-owner staff only; creating an owner, resetting an
 * owner's PIN or deactivating an owner needs an owner or founder. Anything else is refused.
 */
function needActor(ctx, targetRole) {
  if (!isManagerRole(ctx.role)) throw new StayError('notAllowed')
  if (targetRole === 'owner' && !OWNER_LEVEL.includes(ctx.role)) throw new StayError('ownerOnly')
}

const audit = (batch, ctx, hotelId, action, staffId, summary) =>
  addAuditOp(batch, { ...ctx, hotelId }, auditEntry(action, { entity: 'settings', entityId: staffId, summary }))

export async function addStaff(hotelId, { name, role, pin }, ctx) {
  needArgs({ ...ctx, hotelId })
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ')
  if (!clean || clean.length > 60) throw new StayError('badName')
  if (!STAFF_ROLES.includes(role)) throw new StayError('badRole')
  if (!validatePin(pin).ok) throw new StayError('badPin')
  needActor(ctx, role)
  const salt = newSalt()
  const pinHash = await hashPin(pin, salt)
  const batch = writeBatch(db)
  const ref = newDoc(staffCol(hotelId))
  batch.set(ref, { name: clean, role, active: true, salt, pinHash, createdAt: serverTimestamp(), createdBy: ctx.staffId })
  audit(batch, ctx, hotelId, 'staff_added', ref.id, { role })
  return finish(batch, ref.id)
}

export async function resetStaffPin(hotelId, staffId, pin, ctx) {
  needArgs({ ...ctx, hotelId })
  if (!staffId) throw new StayError('notFound')
  if (!validatePin(pin).ok) throw new StayError('badPin')
  if (!Array.isArray(ctx.staffList)) throw new StayError('missingArgs')
  const target = ctx.staffList.find((s) => s.id === staffId)
  if (!target) throw new StayError('notFound')
  needActor(ctx, target.role)
  const salt = newSalt()
  const pinHash = await hashPin(pin, salt)
  const batch = writeBatch(db)
  batch.update(staffDoc(hotelId, staffId), { salt, pinHash, pinResetAt: serverTimestamp(), pinResetBy: ctx.staffId })
  audit(batch, ctx, hotelId, 'staff_pin_reset', staffId)
  return finish(batch, staffId)
}

/** `ctx.staffList` is the current staff (live list from the screen): the last-owner check needs it. */
export async function setStaffActive(hotelId, staffId, active, ctx) {
  needArgs({ ...ctx, hotelId })
  if (!Array.isArray(ctx.staffList)) throw new StayError('missingArgs')
  const target = ctx.staffList.find((s) => s.id === staffId)
  if (!target) throw new StayError('notFound')
  needActor(ctx, target.role)
  if (!active) {
    if (staffId === ctx.staffId) throw new StayError('selfDeactivate')
    const check = canDeactivate(ctx.staffList, staffId)
    if (!check.ok) throw new StayError('lastOwner')
  }
  const batch = writeBatch(db)
  batch.update(staffDoc(hotelId, staffId), { active: Boolean(active) })
  audit(batch, ctx, hotelId, active ? 'staff_reactivated' : 'staff_deactivated', staffId)
  return finish(batch, staffId)
}
