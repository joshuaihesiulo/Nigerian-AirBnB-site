import { doc, getDoc } from 'firebase/firestore'
import { staffCol } from '../firebase/refs'
import { verifyPin, lockoutState, registerFailure } from '../domain/pin'

// PIN lockout state is per device (one counter for every staff member), so a wrong
// guess anywhere counts, whether it is a staff switch or a manager approval.
export const ATTEMPTS_KEY = 'os.pin.attempts'

export const readJson = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}

export const writeJson = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage unavailable: lockout then only lasts for this page load
  }
}

/**
 * Check one staff member's PIN against the (cached) staff doc and keep the device lockout
 * counter. The single place that does this: SessionContext.switchStaff and the manager
 * approval prompt both call it, so the counter can never be bypassed by using the other.
 * Resolves { ok: true, staff } | { ok: false, reason: 'locked', remainingMs } | { ok: false, reason: 'wrong' }.
 */
export async function checkStaffPin(hotelId, staffId, pin) {
  const now = Date.now()
  const attempts = readJson(ATTEMPTS_KEY)
  const lock0 = lockoutState(attempts, now)
  if (lock0.locked) return { ok: false, reason: 'locked', remainingMs: lock0.remainingMs }

  let data = null
  try {
    const snap = await getDoc(doc(staffCol(hotelId), staffId))
    data = snap.exists() ? snap.data() : null
  } catch {
    data = null
  }
  const good = data && data.active !== false ? await verifyPin(pin, data.salt, data.pinHash) : false
  if (good) {
    writeJson(ATTEMPTS_KEY, null)
    return { ok: true, staff: { id: staffId, name: data.name, role: data.role } }
  }
  const next = registerFailure(attempts, now)
  writeJson(ATTEMPTS_KEY, next)
  const after = lockoutState(next, now)
  if (after.locked) return { ok: false, reason: 'locked', remainingMs: after.remainingMs }
  return { ok: false, reason: 'wrong' }
}
