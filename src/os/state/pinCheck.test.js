import { describe, it, expect, vi, beforeEach } from 'vitest'
import { hashPin } from '../domain/pin'

const h = vi.hoisted(() => ({ staff: {} }))

vi.mock('../firebase/refs', () => ({ staffCol: (hotelId) => ({ hotelId }) }))
vi.mock('firebase/firestore', () => ({
  doc: (col, id) => ({ col, id }),
  getDoc: vi.fn(async (ref) => {
    const d = h.staff[ref.id]
    return { exists: () => !!d, data: () => d }
  }),
}))

import { checkStaffPin, ATTEMPTS_KEY } from './pinCheck'

beforeEach(async () => {
  localStorage.clear()
  h.staff = { mgr: { name: 'Bola', role: 'manager', salt: 'abcd', pinHash: await hashPin('1234', 'abcd') } }
})

describe('checkStaffPin', () => {
  it('accepts the right PIN and clears the failure counter', async () => {
    await checkStaffPin('h1', 'mgr', '0000')
    expect(JSON.parse(localStorage.getItem(ATTEMPTS_KEY)).count).toBe(1)
    const res = await checkStaffPin('h1', 'mgr', '1234')
    expect(res).toEqual({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
    expect(localStorage.getItem(ATTEMPTS_KEY)).toBeNull()
  })

  it('locks the device after five wrong PINs, even for the right one', async () => {
    for (let i = 0; i < 4; i++) expect(await checkStaffPin('h1', 'mgr', '0000')).toEqual({ ok: false, reason: 'wrong' })
    const fifth = await checkStaffPin('h1', 'mgr', '0000')
    expect(fifth.reason).toBe('locked')
    const after = await checkStaffPin('h1', 'mgr', '1234')
    expect(after.ok).toBe(false)
    expect(after.reason).toBe('locked')
  })

  it('an unknown staff id is a wrong PIN', async () => {
    expect(await checkStaffPin('h1', 'nobody', '1234')).toEqual({ ok: false, reason: 'wrong' })
  })

  it('refuses a deactivated staff member even with the right PIN, and counts it as a failure', async () => {
    h.staff.mgr.active = false
    expect(await checkStaffPin('h1', 'mgr', '1234')).toEqual({ ok: false, reason: 'wrong' })
    expect(JSON.parse(localStorage.getItem(ATTEMPTS_KEY)).count).toBe(1)
    h.staff.mgr.active = true
    expect((await checkStaffPin('h1', 'mgr', '1234')).ok).toBe(true)
  })
})
