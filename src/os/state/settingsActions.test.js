import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  hotelDoc: (hid) => ({ path: `hotels/${hid}` }),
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
      update: (ref, data) => ops.push({ type: 'update', path: ref.path, data }),
      set: (ref, data) => ops.push({ type: 'set', path: ref.path, data }),
      commit: vi.fn(() => Promise.resolve()),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { saveSettings, changedSettingKeys } from './settingsActions'

const ctx = { staffId: 'own', deviceId: 'dev1' }

beforeEach(() => {
  h.batches = []
  h.tracked = []
})

describe('changedSettingKeys', () => {
  it('lists only the settings whose value differs, sorted, never the values', () => {
    const before = { discountPinThresholdKobo: 500000, checkoutWithBalance: 'warn', paymentAccounts: [{ label: 'GTB' }] }
    const after = { ...before, discountPinThresholdKobo: 900000, checkoutWithBalance: 'block', roomReadyAfterVerified: true }
    expect(changedSettingKeys(before, after)).toEqual(['checkoutWithBalance', 'discountPinThresholdKobo', 'roomReadyAfterVerified'])
    expect(changedSettingKeys(before, before)).toEqual([])
    expect(changedSettingKeys(undefined, { a: 1 })).toEqual(['a'])
  })
})

describe('saveSettings', () => {
  it('commits one tracked batch: the hotel settings update and its audit entry', () => {
    const before = { discountPinThresholdKobo: 500000 }
    const after = { discountPinThresholdKobo: 900000 }
    const { committed } = saveSettings('h1', after, ctx, before)
    expect(h.batches).toHaveLength(1)
    const [update, audit] = h.batches[0].ops
    expect(update).toEqual({ type: 'update', path: 'hotels/h1', data: { settings: after } })
    expect(audit.path).toBe('hotels/h1/audit/auto1')
    expect(audit.data).toMatchObject({
      action: 'settings_saved', entity: 'settings', entityId: 'h1',
      summary: { changed: 'discountPinThresholdKobo' }, staffId: 'own', deviceId: 'dev1',
    })
    expect(h.batches[0].commit).toHaveBeenCalledTimes(1)
    expect(h.tracked).toHaveLength(1)
    return expect(committed).resolves.toBeUndefined()
  })

  it('still audits when called without the previous settings: every key counts as changed', () => {
    saveSettings('h1', { a: 1 }, ctx)
    expect(h.batches[0].ops[1].data.summary).toEqual({ changed: 'a' })
  })
})
