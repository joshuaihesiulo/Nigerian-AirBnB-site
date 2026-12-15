import { describe, it, expect } from 'vitest'
import { validatePin, isActive, activeStaff, canDeactivate, hasDuplicateName, STAFF_ROLES } from './staffRules'

describe('validatePin', () => {
  it('accepts 4 to 6 digits that are neither repeated nor a straight run', () => {
    for (const p of ['2580', '1357', '908172', '4827']) expect(validatePin(p)).toEqual({ ok: true })
  })
  it('rejects wrong length or non-digits', () => {
    for (const p of ['123', '1234567', '12a4', '', ' 2580', '25 80', null, undefined, 2580]) {
      expect(validatePin(p)).toEqual({ ok: false, reasonKey: 'staff.pin.err.format' })
    }
  })
  it('rejects all the same digit', () => {
    expect(validatePin('0000')).toEqual({ ok: false, reasonKey: 'staff.pin.err.repeated' })
    expect(validatePin('777777')).toEqual({ ok: false, reasonKey: 'staff.pin.err.repeated' })
  })
  it('rejects straight runs up or down', () => {
    for (const p of ['1234', '4321', '123456', '6543', '3456']) {
      expect(validatePin(p)).toEqual({ ok: false, reasonKey: 'staff.pin.err.sequence' })
    }
  })
})

describe('staff helpers', () => {
  const list = [
    { id: 'o1', name: 'Ola', role: 'owner' },
    { id: 'm1', name: 'Mo', role: 'manager', active: false },
    { id: 'o2', name: 'Ife', role: 'owner', active: false },
  ]
  it('treats a missing active flag as active', () => {
    expect(isActive({})).toBe(true)
    expect(isActive({ active: true })).toBe(true)
    expect(isActive({ active: false })).toBe(false)
    expect(activeStaff(list).map((s) => s.id)).toEqual(['o1'])
  })
  it('refuses to deactivate the last active owner, allows others', () => {
    expect(canDeactivate(list, 'o1')).toEqual({ ok: false, reasonKey: 'staff.err.lastOwner' })
    expect(canDeactivate([...list, { id: 'o3', name: 'X', role: 'owner' }], 'o1')).toEqual({ ok: true })
    expect(canDeactivate(list, 'm1')).toEqual({ ok: true })
    expect(canDeactivate(list, 'nope')).toEqual({ ok: false, reasonKey: 'staff.err.notFound' })
  })
  it('detects duplicate names ignoring case and spacing', () => {
    expect(hasDuplicateName(list, '  ola ')).toBe(true)
    expect(hasDuplicateName(list, 'Zed')).toBe(false)
  })
  it('only offers reception, manager and owner roles', () => {
    expect(STAFF_ROLES).toEqual(['reception', 'manager', 'owner'])
  })
})
