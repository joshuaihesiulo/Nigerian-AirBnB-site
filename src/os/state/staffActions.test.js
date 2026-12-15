import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  staffCol: (hid) => ({ path: `hotels/${hid}/staff` }),
  staffDoc: (hid, id) => ({ path: `hotels/${hid}/staff/${id}`, id }),
  auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('../domain/pin', () => ({ hashPin: vi.fn(async (_pin, salt) => `hash-of-${salt}`) }))
vi.mock('firebase/firestore', () => ({
  doc: (col) => ({ path: `${col.path}/auto1`, id: 'auto1' }),
  serverTimestamp: () => 'SERVER_TS',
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

import { addStaff, resetStaffPin, setStaffActive } from './staffActions'
import { hashPin } from '../domain/pin'

const ctx = { staffId: 'own', deviceId: 'dev1', role: 'owner' }
const mgr = { staffId: 'm1', deviceId: 'dev1', role: 'manager' }
const list = [
  { id: 'own', name: 'Ola', role: 'owner' },
  { id: 'r1', name: 'Ada', role: 'reception' },
  { id: 'm1', name: 'Mo', role: 'manager' },
]

beforeEach(() => {
  h.batches = []
  h.tracked = []
  hashPin.mockClear()
})

const code = async (p) => {
  try {
    await p
  } catch (e) {
    return e.code
  }
  return null
}

describe('addStaff', () => {
  it('writes one tracked batch: the staff doc with a salted hash and an audit entry without the PIN', async () => {
    const res = await addStaff('h1', { name: '  Bola  ', role: 'manager', pin: '2580' }, ctx)
    expect(res.id).toBe('auto1')
    expect(h.batches).toHaveLength(1)
    const [staff, audit] = h.batches[0].ops
    expect(staff.path).toBe('hotels/h1/staff/auto1')
    expect(staff.data).toMatchObject({ name: 'Bola', role: 'manager', active: true, createdBy: 'own' })
    expect(staff.data.salt).toMatch(/^[0-9a-f]{16,}$/)
    expect(staff.data.pinHash).toBe(`hash-of-${staff.data.salt}`)
    expect(audit.data).toMatchObject({
      action: 'staff_added', entity: 'settings', entityId: 'auto1', summary: { role: 'manager' }, staffId: 'own', deviceId: 'dev1',
    })
    expect(JSON.stringify(h.batches[0].ops)).not.toContain('2580')
    expect(h.tracked).toHaveLength(1)
    await expect(res.committed).resolves.toBeUndefined()
  })
  it('refuses a bad name, role or PIN before any write', async () => {
    expect(await code(addStaff('h1', { name: '  ', role: 'manager', pin: '2580' }, ctx))).toBe('badName')
    expect(await code(addStaff('h1', { name: 'X', role: 'founder', pin: '2580' }, ctx))).toBe('badRole')
    expect(await code(addStaff('h1', { name: 'X', role: 'manager', pin: '1234' }, ctx))).toBe('badPin')
    expect(await code(addStaff('h1', { name: 'X', role: 'manager', pin: '2580' }, {}))).toBe('missingArgs')
    expect(h.batches).toHaveLength(0)
  })
  it('allows a duplicate name (the screen flags it)', async () => {
    await addStaff('h1', { name: 'Ada', role: 'reception', pin: '2580' }, ctx)
    expect(h.batches).toHaveLength(1)
  })
})

describe('resetStaffPin', () => {
  it('replaces salt and hash only, audits without the PIN', async () => {
    await resetStaffPin('h1', 'r1', '9081', { ...ctx, staffList: list })
    const [upd, audit] = h.batches[0].ops
    expect(upd.type).toBe('update')
    expect(upd.path).toBe('hotels/h1/staff/r1')
    expect(Object.keys(upd.data).sort()).toEqual(['pinHash', 'pinResetAt', 'pinResetBy', 'salt'])
    expect(audit.data).toMatchObject({ action: 'staff_pin_reset', entity: 'settings', entityId: 'r1' })
    expect(JSON.stringify(h.batches[0].ops)).not.toContain('9081')
  })
  it('refuses a weak PIN before any write', async () => {
    expect(await code(resetStaffPin('h1', 'r1', '0000', { ...ctx, staffList: list }))).toBe('badPin')
    expect(h.batches).toHaveLength(0)
  })
})

describe('setStaffActive', () => {
  it('deactivates and reactivates with the matching audit action', async () => {
    await setStaffActive('h1', 'r1', false, { ...ctx, staffList: list })
    await setStaffActive('h1', 'r1', true, { ...ctx, staffList: list })
    expect(h.batches[0].ops[0]).toMatchObject({ type: 'update', path: 'hotels/h1/staff/r1', data: { active: false } })
    expect(h.batches[0].ops[1].data.action).toBe('staff_deactivated')
    expect(h.batches[1].ops[0].data).toEqual({ active: true })
    expect(h.batches[1].ops[1].data.action).toBe('staff_reactivated')
  })
  it('refuses to deactivate the last active owner', async () => {
    expect(await code(setStaffActive('h1', 'own', false, { ...ctx, staffId: 'founder1', role: 'founder', staffList: list }))).toBe('lastOwner')
    expect(h.batches).toHaveLength(0)
  })
  it('needs the staff list to decide, and a known person', async () => {
    expect(await code(setStaffActive('h1', 'r1', false, ctx))).toBe('missingArgs')
    expect(await code(setStaffActive('h1', 'zzz', false, { ...ctx, staffList: list }))).toBe('notFound')
  })
})

describe('who may manage owners (UI rule: the server cannot tell staff roles apart on a shared device)', () => {
  it('a manager can add reception and manager staff but not an owner', async () => {
    await addStaff('h1', { name: 'X', role: 'reception', pin: '2580' }, mgr)
    await addStaff('h1', { name: 'Y', role: 'manager', pin: '2580' }, mgr)
    expect(h.batches).toHaveLength(2)
    expect(await code(addStaff('h1', { name: 'Z', role: 'owner', pin: '2580' }, mgr))).toBe('ownerOnly')
    expect(h.batches).toHaveLength(2)
  })
  it('reception and an unknown role cannot add anyone', async () => {
    expect(await code(addStaff('h1', { name: 'X', role: 'reception', pin: '2580' }, { ...mgr, role: 'reception' }))).toBe('notAllowed')
    expect(await code(addStaff('h1', { name: 'X', role: 'reception', pin: '2580' }, { ...mgr, role: undefined }))).toBe('notAllowed')
  })
  it('an owner and a founder can add an owner', async () => {
    await addStaff('h1', { name: 'Z', role: 'owner', pin: '2580' }, ctx)
    await addStaff('h1', { name: 'Z2', role: 'owner', pin: '2580' }, { ...ctx, role: 'founder' })
    expect(h.batches).toHaveLength(2)
  })
  it('a manager cannot reset an owner PIN but can reset reception', async () => {
    expect(await code(resetStaffPin('h1', 'own', '9081', { ...mgr, staffList: list }))).toBe('ownerOnly')
    expect(h.batches).toHaveLength(0)
    await resetStaffPin('h1', 'r1', '9081', { ...mgr, staffList: list })
    expect(h.batches).toHaveLength(1)
  })
  it('resetting a PIN needs the staff list to know the target role', async () => {
    expect(await code(resetStaffPin('h1', 'r1', '9081', ctx))).toBe('missingArgs')
  })
  it('a manager cannot deactivate an owner', async () => {
    const two = [...list, { id: 'o2', name: 'O2', role: 'owner' }]
    expect(await code(setStaffActive('h1', 'own', false, { ...mgr, staffList: two }))).toBe('ownerOnly')
    expect(h.batches).toHaveLength(0)
  })
  it('refuses deactivating yourself, but a manager can deactivate reception', async () => {
    expect(await code(setStaffActive('h1', 'own', false, { ...ctx, staffList: [...list, { id: 'o2', name: 'O2', role: 'owner' }] }))).toBe('selfDeactivate')
    expect(await code(setStaffActive('h1', 'm1', false, { ...mgr, staffList: list }))).toBe('selfDeactivate')
    expect(h.batches).toHaveLength(0)
    await setStaffActive('h1', 'r1', false, { ...mgr, staffList: list })
    expect(h.batches).toHaveLength(1)
  })
})
