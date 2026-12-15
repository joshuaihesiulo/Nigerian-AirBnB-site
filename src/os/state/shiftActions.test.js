import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], nextId: 0, tracked: [], openDocs: 0, pin: { ok: true } }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  shiftsCol: (hid) => ({ path: `hotels/${hid}/shifts` }),
  shiftDoc: (hid, id) => ({ path: `hotels/${hid}/shifts/${id}`, id }),
  auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
  ledgerCol: (hid) => ({ path: `hotels/${hid}/ledger` }),
  bookingsCol: (hid) => ({ path: `hotels/${hid}/bookings` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('./pinCheck', () => ({ checkStaffPin: vi.fn(async () => h.pin) }))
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
  getDocsFromCache: vi.fn(async () => ({ docs: new Array(h.openDocs).fill({}) })),
  writeBatch: () => {
    const ops = []
    const batch = {
      ops,
      set: (ref, data) => ops.push({ type: 'set', path: ref.path, data }),
      update: (ref, data) => ops.push({ type: 'update', path: ref.path, data }),
      commit: vi.fn(() => Promise.resolve()),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { openShift, closeShift } from './shiftActions'
import { checkStaffPin } from './pinCheck'

const ctx = { hotelId: 'h1', staffId: 'rec', deviceId: 'dev1' }
const NOW = Date.parse('2026-12-02T12:00:00Z')
const shift = { id: 'sh1', status: 'open', openedAt: NOW - 3600000, openingCashKobo: 1000000, deviceId: 'dev1' }
const pay = (id, amountKobo, clientAt, method = 'cash') => ({ id, kind: 'payment', method, amountKobo, clientAt, deviceId: 'dev1' })
const rev = (id, targetId, amountKobo, clientAt) => ({ id, kind: 'reversal', targetId, amountKobo, clientAt })
const auditOps = (b) => b.ops.filter((o) => o.path.includes('/audit/'))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  h.batches = []
  h.nextId = 0
  h.tracked = []
  h.openDocs = 0
  h.pin = { ok: true }
})
afterEach(() => vi.useRealTimers())

describe('openShift', () => {
  it('queues one batch: the shift and its audit op', async () => {
    const res = await openShift(ctx, { openingCashKobo: 1000000 })
    expect(h.batches).toHaveLength(1)
    const [shiftOp] = h.batches[0].ops
    expect(shiftOp.data).toEqual({ status: 'open', openedBy: 'rec', openedAt: NOW, openingCashKobo: 1000000, deviceId: 'dev1' })
    expect(auditOps(h.batches[0])).toHaveLength(1)
    expect(auditOps(h.batches[0])[0].data).toMatchObject({ action: 'shift_opened', entity: 'shift', staffId: 'rec', deviceId: 'dev1' })
    expect(res.id).toBeTruthy()
    expect(h.tracked).toHaveLength(1)
  })
  it('refuses a second open shift on this device', async () => {
    h.openDocs = 1
    await expect(openShift(ctx, { openingCashKobo: 0 })).rejects.toMatchObject({ code: 'shiftAlreadyOpen' })
    expect(h.batches).toHaveLength(0)
  })
  it.each([-1, 1.5, NaN, '100'])('rejects %s as badAmount', async (v) => {
    await expect(openShift(ctx, { openingCashKobo: v })).rejects.toMatchObject({ code: 'badAmount' })
    expect(h.batches).toHaveLength(0)
  })
})

describe('closeShift', () => {
  it('a wrong PIN writes nothing', async () => {
    h.pin = { ok: false, reason: 'wrong' }
    await expect(closeShift(ctx, shift, { countedCashKobo: 1000000, entries: [], pin: '0000' })).rejects.toMatchObject({ code: 'wrongPin' })
    h.pin = { ok: false, reason: 'locked', remainingMs: 1000 }
    await expect(closeShift(ctx, shift, { countedCashKobo: 1000000, entries: [], pin: '0000' })).rejects.toMatchObject({ code: 'pinLocked' })
    expect(h.batches).toHaveLength(0)
  })
  it('writes expected cash from the shift totals, plus one audit op, in one batch', async () => {
    const entries = [pay('p1', 500000, NOW - 1800000), pay('p2', 2000000, NOW - 1700000, 'transfer')]
    await closeShift(ctx, shift, { countedCashKobo: 1450000, entries, pin: '3333' })
    expect(h.batches).toHaveLength(1)
    const upd = h.batches[0].ops[0]
    expect(upd.type).toBe('update')
    expect(upd.path).toBe('hotels/h1/shifts/sh1')
    expect(upd.data).toMatchObject({
      status: 'closed', closedAt: NOW, countedCashKobo: 1450000, expectedCashKobo: 1500000,
      unverifiedCount: 1, signedOffBy: 'rec',
    })
    expect(upd.data.totals.cashReceivedKobo).toBe(500000)
    expect(upd.data.totals.unverifiedIds).toBeUndefined()
    expect(auditOps(h.batches[0])).toHaveLength(1)
    expect(auditOps(h.batches[0])[0].data.action).toBe('shift_closed')
  })
  it('a cash payment and its reversal inside the shift leave expected cash at the float', async () => {
    const entries = [pay('p1', 500000, NOW - 1800000), rev('r1', 'p1', 500000, NOW - 1700000)]
    await closeShift(ctx, shift, { countedCashKobo: 1000000, entries, pin: '3333' })
    expect(h.batches[0].ops[0].data.expectedCashKobo).toBe(1000000)
  })
  it.each([undefined, null, '', -5, 'abc', 1.5])('rejects counted cash %s and writes nothing', async (v) => {
    await expect(closeShift(ctx, shift, { countedCashKobo: v, entries: [], pin: '3333' })).rejects.toMatchObject({ code: 'badAmount' })
    expect(h.batches).toHaveLength(0)
  })
  it('in practice, checks the PIN against the real hotel staff and writes under the practice hotel (I-3)', async () => {
    checkStaffPin.mockClear()
    const pctx = { ...ctx, hotelId: 'h1__practice1' }
    await closeShift(pctx, shift, { countedCashKobo: 1000000, entries: [], pin: '3333' })
    expect(checkStaffPin).toHaveBeenCalledWith('h1', 'rec', '3333')
    const b = h.batches.at(-1)
    expect(b.ops.every((o) => o.path.startsWith('hotels/h1__practice1/'))).toBe(true)
  })

  it('refuses a shift that is already closed', async () => {
    await expect(closeShift(ctx, { ...shift, status: 'closed' }, { countedCashKobo: 0, entries: [], pin: '3333' })).rejects.toMatchObject({ code: 'notOpen' })
    expect(h.batches).toHaveLength(0)
  })
})
