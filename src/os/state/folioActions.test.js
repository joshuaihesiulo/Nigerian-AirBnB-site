import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], nextId: 0, tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  ledgerCol: (hid) => ({ path: `hotels/${hid}/ledger` }),
  auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('firebase/firestore', () => ({
  doc: (col, id) => {
    const docId = id ?? `auto${++h.nextId}`
    return { path: `${col.path}/${docId}`, id: docId }
  },
  serverTimestamp: () => 'SERVER_TS',
  query: (col) => col,
  where: () => null,
  getDoc: vi.fn(),
  getDocFromCache: vi.fn(),
  getDocsFromCache: vi.fn(async () => ({ docs: [] })),
  writeBatch: () => {
    const ops = []
    const batch = {
      ops,
      set: (ref, data) => ops.push({ path: ref.path, data }),
      commit: vi.fn(() => Promise.resolve()),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { postCharge, postDiscount, recordPayment, verifyPayment, reverseEntry } from './folioActions'

const ctx = { hotelId: 'h1', staffId: 'rec', deviceId: 'dev1', settings: { discountPinThresholdKobo: 500000 } }
const written = () => h.batches.at(-1).ops[0].data

beforeEach(() => {
  h.batches = []
  h.nextId = 0
  h.tracked = []
})

const auditOps = () => h.batches.at(-1).ops.filter((o) => o.path.includes('/audit/'))

describe('folio actions audit', () => {
  it('each action adds exactly one audit op in the same batch, without free text in the summary', async () => {
    await postCharge(ctx, 'b1', { label: 'Laundry for Ada', amountKobo: 150000 })
    expect(auditOps()).toHaveLength(1)
    expect(auditOps()[0].data).toMatchObject({ action: 'charge_posted', entity: 'ledger', bookingId: 'b1', staffId: 'rec', deviceId: 'dev1', summary: { amountKobo: 150000 } })
    expect(JSON.stringify(auditOps()[0].data.summary)).not.toContain('Ada')
    await recordPayment(ctx, 'b1', { method: 'cash', amountKobo: 5000 })
    expect(auditOps()[0].data).toMatchObject({ action: 'payment_recorded', summary: { amountKobo: 5000, method: 'cash' } })
    await verifyPayment(ctx, 'p1', 'b1', { result: 'rejected', evidence: 'bank_alert' })
    expect(auditOps()[0].data).toMatchObject({ action: 'payment_rejected', summary: { evidence: 'bank_alert' } })
    await postDiscount(ctx, 'b1', { amountKobo: 100, reason: 'regular' })
    expect(auditOps()[0].data).toMatchObject({ action: 'discount_posted', reason: 'regular' })
    await reverseEntry(ctx, { id: 'e1', kind: 'charge', bookingId: 'b1', amountKobo: 100 }, 'mistake', [])
    expect(auditOps()[0].data).toMatchObject({ action: 'entry_reversed', reason: 'mistake' })
  })

  it('a validation failure writes no batch and no audit op', async () => {
    await expect(postCharge(ctx, 'b1', { label: 'x', amountKobo: -1 })).rejects.toThrow('badAmount')
    expect(h.batches).toHaveLength(0)
  })
})

describe('folio actions', () => {
  it('posts an extra charge as one ledger entry, tracked once', async () => {
    await postCharge(ctx, 'b1', { label: 'Laundry', amountKobo: 150000 })
    expect(h.batches).toHaveLength(1)
    expect(written()).toMatchObject({
      kind: 'charge', chargeType: 'extra', bookingId: 'b1', amountKobo: 150000, label: 'Laundry',
      staffId: 'rec', deviceId: 'dev1', at: 'SERVER_TS',
    })
    expect(h.tracked).toHaveLength(1)
  })

  it('rejects non-integer, zero and negative amounts', async () => {
    await expect(postCharge(ctx, 'b1', { label: 'x', amountKobo: 10.5 })).rejects.toMatchObject({ code: 'badAmount' })
    await expect(postCharge(ctx, 'b1', { label: 'x', amountKobo: 0 })).rejects.toMatchObject({ code: 'badAmount' })
    await expect(recordPayment(ctx, 'b1', { method: 'cash', amountKobo: -5 })).rejects.toMatchObject({ code: 'badAmount' })
    expect(h.batches).toHaveLength(0)
  })

  it('needs approval for a discount above the threshold, and a reason always', async () => {
    await expect(postDiscount(ctx, 'b1', { amountKobo: 600000, reason: 'VIP' })).rejects.toMatchObject({ code: 'approvalRequired' })
    await expect(postDiscount(ctx, 'b1', { amountKobo: 1000, reason: ' ' })).rejects.toMatchObject({ code: 'reasonRequired' })
    await postDiscount(ctx, 'b1', { amountKobo: 600000, reason: 'VIP', approvedBy: 'mgr' })
    expect(written()).toMatchObject({ kind: 'discount', approvedBy: 'mgr' })
  })

  it('needs an account for transfer and pos, not for cash', async () => {
    await expect(recordPayment(ctx, 'b1', { method: 'transfer', amountKobo: 100 })).rejects.toMatchObject({ code: 'accountRequired' })
    await recordPayment(ctx, 'b1', { method: 'cash', amountKobo: 100 })
    await recordPayment(ctx, 'b1', { method: 'pos', amountKobo: 100, accountId: 'pos-1', reference: 'RRN123' })
    expect(written()).toMatchObject({ kind: 'payment', method: 'pos', accountId: 'pos-1', reference: 'RRN123' })
  })

  it('verifies a payment with a separate zero-amount entry that points at it', async () => {
    await verifyPayment(ctx, 'p1', 'b1', { result: 'verified', evidence: 'bank_alert' })
    expect(written()).toMatchObject({ kind: 'verification', targetId: 'p1', result: 'verified', amountKobo: 0 })
    await expect(verifyPayment(ctx, 'p1', 'b1', { result: 'maybe', evidence: 'other' })).rejects.toMatchObject({ code: 'badResult' })
  })

  it('reverses a payment once, never a reversal, and needs a reason', async () => {
    const pay = { id: 'p1', kind: 'payment', bookingId: 'b1', amountKobo: 700000, label: 'Payment' }
    await expect(reverseEntry(ctx, pay, '', [])).rejects.toMatchObject({ code: 'reasonRequired' })
    await reverseEntry(ctx, pay, 'Wrong booking', [pay])
    expect(written()).toMatchObject({ kind: 'reversal', targetId: 'p1', amountKobo: 700000, reason: 'Wrong booking' })
    const rev = { id: 'x1', kind: 'reversal', targetId: 'p1', bookingId: 'b1', amountKobo: 700000 }
    await expect(reverseEntry(ctx, rev, 'again', [pay, rev])).rejects.toMatchObject({ code: 'cannotReverse' })
    await expect(reverseEntry(ctx, pay, 'again', [pay, rev])).rejects.toMatchObject({ code: 'cannotReverse' })
  })
})
