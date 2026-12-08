import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  guestDoc: (hid, id) => ({ path: `hotels/${hid}/guests/${id}` }),
  auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('firebase/firestore', () => ({
  doc: (col) => ({ path: `${col.path}/auto1`, id: 'auto1' }),
  serverTimestamp: () => 'SERVER_TS',
  writeBatch: () => {
    const ops = []
    const batch = {
      ops,
      set: (ref, data, options) => ops.push({ path: ref.path, data, options }),
      commit: vi.fn(() => Promise.resolve()),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { saveGuestFields } from './guestActions'

const ctx = { hotelId: 'h1', staffId: 'rec', deviceId: 'dev1' }

beforeEach(() => {
  h.batches = []
  h.tracked = []
})

describe('saveGuestFields', () => {
  it('merges trimmed fields into the guest doc in one tracked batch', async () => {
    const res = await saveGuestFields(ctx, 'p2348031234567', { address: ' 12 Marina ', nextOfKin: '' })
    expect(res.id).toBe('p2348031234567')
    expect(h.batches).toHaveLength(1)
    const ops = h.batches[0].ops
    expect(ops).toHaveLength(2)
    expect(ops[0]).toEqual({
      path: 'hotels/h1/guests/p2348031234567',
      data: { fields: { address: '12 Marina', nextOfKin: '' }, updatedAt: 'SERVER_TS', updatedBy: 'rec' },
      options: { merge: true },
    })
    // Same batch: an audit entry naming the fields changed, never their values.
    expect(ops[1].path).toBe('hotels/h1/audit/auto1')
    expect(ops[1].data).toMatchObject({
      action: 'guest_fields_saved', entity: 'guest', entityId: 'p2348031234567',
      summary: { fields: 'address,nextOfKin' }, staffId: 'rec', deviceId: 'dev1',
    })
    expect(JSON.stringify(ops[1].data)).not.toContain('Marina')
    expect(h.tracked).toHaveLength(1)
  })

  it('needs a guest id and a signed-in staff member', async () => {
    await expect(saveGuestFields(ctx, '', {})).rejects.toMatchObject({ code: 'noGuest' })
    await expect(saveGuestFields({ hotelId: 'h1' }, 'g', {})).rejects.toMatchObject({ code: 'missingArgs' })
    expect(h.batches).toHaveLength(0)
  })
})
