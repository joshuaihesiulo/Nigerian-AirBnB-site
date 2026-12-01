import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ guestDoc: (hid, id) => ({ path: `hotels/${hid}/guests/${id}` }) }))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('firebase/firestore', () => ({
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
    expect(h.batches[0].ops).toEqual([
      {
        path: 'hotels/h1/guests/p2348031234567',
        data: { fields: { address: '12 Marina', nextOfKin: '' }, updatedAt: 'SERVER_TS', updatedBy: 'rec' },
        options: { merge: true },
      },
    ])
    expect(h.tracked).toHaveLength(1)
  })

  it('needs a guest id and a signed-in staff member', async () => {
    await expect(saveGuestFields(ctx, '', {})).rejects.toMatchObject({ code: 'noGuest' })
    await expect(saveGuestFields({ hotelId: 'h1' }, 'g', {})).rejects.toMatchObject({ code: 'missingArgs' })
    expect(h.batches).toHaveLength(0)
  })
})
