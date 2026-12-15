// Staff rules: PIN strength, active flag, last-owner protection. Pure.
export const STAFF_ROLES = ['reception', 'manager', 'owner']

export function validatePin(pin) {
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) return { ok: false, reasonKey: 'staff.pin.err.format' }
  if (/^(\d)\1+$/.test(pin)) return { ok: false, reasonKey: 'staff.pin.err.repeated' }
  const d = [...pin].map(Number)
  const step = d[1] - d[0]
  if ((step === 1 || step === -1) && d.every((x, i) => i === 0 || x - d[i - 1] === step)) {
    return { ok: false, reasonKey: 'staff.pin.err.sequence' }
  }
  return { ok: true }
}

/** A staff doc without the flag (every seeded or older one) is active. */
export const isActive = (s) => s?.active !== false
export const activeStaff = (list) => (list ?? []).filter(isActive)

export function canDeactivate(list, staffId) {
  const target = (list ?? []).find((s) => s.id === staffId)
  if (!target) return { ok: false, reasonKey: 'staff.err.notFound' }
  if (target.role === 'owner' && isActive(target)) {
    const others = activeStaff(list).filter((s) => s.role === 'owner' && s.id !== staffId)
    if (others.length === 0) return { ok: false, reasonKey: 'staff.err.lastOwner' }
  }
  return { ok: true }
}

const key = (n) => String(n ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
export const hasDuplicateName = (list, name) => (list ?? []).some((s) => key(s.name) === key(name))
