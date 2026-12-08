import { writeBatch } from 'firebase/firestore'
import { db } from '../firebase/client'
import { ledgerCol } from '../firebase/refs'
import { canReverse } from '../domain/folio'
import { addAuditOp } from './auditOps'
import { auditEntry } from '../domain/audit'
import { StayError, cachedLedger, newDoc, stamp, needArgs, isKobo, finish } from './actionBase'

const METHODS = ['cash', 'transfer', 'pos', 'other']
const EVIDENCE = ['pos_slip', 'bank_alert', 'other']
const RESULTS = ['verified', 'rejected']

function post(ctx, fields, audit) {
  const batch = writeBatch(db)
  const ref = newDoc(ledgerCol(ctx.hotelId))
  batch.set(ref, {
    kind: null, bookingId: null, amountKobo: 0, label: null, reason: null, chargeType: null, night: null,
    method: null, accountId: null, reference: null, targetId: null, result: null, approvedBy: null,
    ...fields, ...stamp(ctx),
  })
  addAuditOp(batch, ctx, auditEntry(audit.action, {
    entity: 'ledger', entityId: ref.id, bookingId: fields.bookingId, reason: audit.reason, summary: audit.summary,
  }))
  return finish(batch, ref.id)
}

const text = (v) => String(v ?? '').trim()

export async function postCharge(ctx, bookingId, { label, amountKobo }) {
  needArgs(ctx)
  if (!isKobo(amountKobo)) throw new StayError('badAmount')
  if (!text(label)) throw new StayError('labelRequired')
  return post(ctx, { kind: 'charge', bookingId, amountKobo, label: text(label), chargeType: 'extra' }, {
    action: 'charge_posted', summary: { amountKobo },
  })
}

export async function postDiscount(ctx, bookingId, { amountKobo, reason, approvedBy }) {
  needArgs(ctx)
  if (!isKobo(amountKobo)) throw new StayError('badAmount')
  if (!text(reason)) throw new StayError('reasonRequired')
  const limit = ctx.settings?.discountPinThresholdKobo ?? 0
  if (amountKobo > limit && !approvedBy) throw new StayError('approvalRequired')
  return post(ctx, {
    kind: 'discount', bookingId, amountKobo, label: 'Discount', reason: text(reason), approvedBy: approvedBy ?? null,
  }, {
    action: 'discount_posted', reason: text(reason),
    summary: approvedBy ? { amountKobo, approvedBy } : { amountKobo },
  })
}

export async function recordPayment(ctx, bookingId, { method, amountKobo, accountId, reference, note }) {
  needArgs(ctx)
  if (!METHODS.includes(method)) throw new StayError('badMethod')
  if (!isKobo(amountKobo)) throw new StayError('badAmount')
  if ((method === 'transfer' || method === 'pos') && !accountId) throw new StayError('accountRequired')
  return post(ctx, {
    kind: 'payment', bookingId, amountKobo, label: 'Payment', reason: text(note) || null, method,
    accountId: accountId ?? null, reference: text(reference) || null,
  }, { action: 'payment_recorded', summary: { amountKobo, method } })
}

/** A verification is its own entry; the payment is never edited. amountKobo is 0 (it moves no money). */
export async function verifyPayment(ctx, paymentId, bookingId, { result, evidence, note }) {
  needArgs(ctx)
  if (!RESULTS.includes(result)) throw new StayError('badResult')
  if (!EVIDENCE.includes(evidence)) throw new StayError('badEvidence')
  return post(ctx, {
    kind: 'verification', bookingId, amountKobo: 0, label: evidence, reason: text(note) || null, targetId: paymentId, result,
  }, { action: result === 'verified' ? 'payment_verified' : 'payment_rejected', summary: { evidence } })
}

/** Corrections are reversals that point at the entry; the original stays. */
export async function reverseEntry(ctx, entry, reason, entries) {
  needArgs(ctx)
  if (!text(reason)) throw new StayError('reasonRequired')
  const ledger = entries ?? ctx.entries ?? (await cachedLedger(ctx.hotelId, entry.bookingId))
  if (!canReverse(entry, ledger)) throw new StayError('cannotReverse')
  return post(ctx, {
    kind: 'reversal', bookingId: entry.bookingId, amountKobo: entry.amountKobo, label: entry.label ?? null,
    reason: text(reason), targetId: entry.id,
  }, { action: 'entry_reversed', reason: text(reason), summary: { amountKobo: entry.amountKobo } })
}
