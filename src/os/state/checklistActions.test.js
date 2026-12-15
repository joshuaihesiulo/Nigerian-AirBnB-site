import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  checklistCol: (hid) => ({ path: `hotels/${hid}/checklist` }),
  paperChecksCol: (hid) => ({ path: `hotels/${hid}/paperChecks` }),
  auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
  ledgerCol: (hid) => ({ path: `hotels/${hid}/ledger` }),
  bookingsCol: (hid) => ({ path: `hotels/${hid}/bookings` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('firebase/firestore', () => ({
  doc: (col, id) => ({ path: `${col.path}/${id ?? 'auto'}`, id: id ?? 'auto' }),
  serverTimestamp: () => 'SERVER_TS',
  query: (col) => col,
  where: () => null,
  getDoc: vi.fn(),
  getDocFromCache: vi.fn(),
  getDocsFromCache: vi.fn(),
  writeBatch: () => {
    const ops = []
    const batch = {
      ops,
      set: (ref, data, opts) => ops.push({ type: 'set', path: ref.path, data, opts }),
      update: (ref, data) => ops.push({ type: 'update', path: ref.path, data }),
      commit: vi.fn(() => Promise.resolve()),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { setChecklistItem, savePaperCheck } from './checklistActions'

const ctx = { hotelId: 'h1', staffId: 'own', deviceId: 'dev1' }
const auditOps = (b) => b.ops.filter((o) => o.path.includes('/audit/'))

beforeEach(() => {
  h.batches = []
  h.tracked = []
})

describe('setChecklistItem', () => {
  it('merges once and writes one audit op in the same batch', async () => {
    const res = await setChecklistItem(ctx, 'exportTest', true)
    expect(h.batches).toHaveLength(1)
    const ops = h.batches[0].ops
    expect(ops).toHaveLength(2)
    expect(ops[0]).toMatchObject({ type: 'set', path: 'hotels/h1/checklist/exportTest', opts: { merge: true } })
    expect(ops[0].data).toMatchObject({ done: true, staffId: 'own', at: 'SERVER_TS' })
    expect(auditOps(h.batches[0])[0].data).toMatchObject({ entity: 'checklist', entityId: 'exportTest', summary: { done: true } })
    expect(res.committed).toBeTruthy()
    expect(h.tracked).toHaveLength(1)
  })
  it('rejects an unknown key and writes nothing', async () => {
    await expect(setChecklistItem(ctx, 'nope', true)).rejects.toMatchObject({ code: 'badItem' })
    expect(h.batches).toHaveLength(0)
  })
})

describe('savePaperCheck', () => {
  const ok = { day: '2026-12-02', paperGuests: 3, paperCashKobo: 5000000, systemGuests: 3, systemCashKobo: 4500000, note: 'secret-note' }
  it('stores paper and system numbers under the day plus one audit op without the note', async () => {
    await savePaperCheck(ctx, ok)
    expect(h.batches).toHaveLength(1)
    const op = h.batches[0].ops[0]
    expect(op.path).toBe('hotels/h1/paperChecks/2026-12-02')
    expect(op.data).toMatchObject({ day: '2026-12-02', paperGuests: 3, paperCashKobo: 5000000, systemGuests: 3, systemCashKobo: 4500000, note: 'secret-note', staffId: 'own' })
    const audit = auditOps(h.batches[0])
    expect(audit).toHaveLength(1)
    expect(audit[0].data.entity).toBe('checklist')
    expect(JSON.stringify(audit[0].data)).not.toContain('secret-note')
  })
  it.each([-1, 1.5, NaN, '100', null, undefined])('rejects paper cash %s and writes nothing', async (v) => {
    await expect(savePaperCheck(ctx, { ...ok, paperCashKobo: v })).rejects.toMatchObject({ code: 'badAmount' })
    expect(h.batches).toHaveLength(0)
  })
  it.each([-1, 1.5, NaN, '3', undefined])('rejects paper guests %s and writes nothing', async (v) => {
    await expect(savePaperCheck(ctx, { ...ok, paperGuests: v })).rejects.toMatchObject({ code: 'badAmount' })
    expect(h.batches).toHaveLength(0)
  })
})
