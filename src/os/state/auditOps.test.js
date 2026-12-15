import { describe, it, expect, vi } from 'vitest'

vi.mock('../firebase/client', () => ({ db: {} }))
vi.mock('../firebase/refs', () => ({ auditCol: (id) => ({ col: 'audit', id }), ledgerCol: vi.fn(), bookingsCol: vi.fn() }))
vi.mock('firebase/firestore', () => ({
  doc: (col) => ({ ref: col, id: 'new1' }),
  serverTimestamp: () => 'TS',
  getDoc: vi.fn(), getDocFromCache: vi.fn(), getDocsFromCache: vi.fn(), query: vi.fn(), where: vi.fn(),
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
}))

import { addAuditOp } from './auditOps'

describe('addAuditOp', () => {
  it('adds one stamped create to the audit collection', () => {
    const batch = { set: vi.fn() }
    addAuditOp(batch, { hotelId: 'h1', staffId: 's1', deviceId: 'd1' }, { action: 'checked_in', entity: 'booking', entityId: 'b1' })
    expect(batch.set).toHaveBeenCalledTimes(1)
    const [ref, data] = batch.set.mock.calls[0]
    expect(ref.ref).toEqual({ col: 'audit', id: 'h1' })
    expect(data).toMatchObject({ action: 'checked_in', entity: 'booking', entityId: 'b1', staffId: 's1', deviceId: 'd1', at: 'TS' })
    expect(typeof data.clientAt).toBe('number')
  })
})
