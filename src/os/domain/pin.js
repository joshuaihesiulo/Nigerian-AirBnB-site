const ITERATIONS = 100000
const MAX_FAILURES = 5
const LOCK_MS = 60000

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function hashPin(pin, salt) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  )
  return toHex(bits)
}

export async function verifyPin(pin, salt, hash) {
  return (await hashPin(pin, salt)) === hash
}

export function lockoutState(attempts, now) {
  const remainingMs = Math.max(0, (attempts?.lockedUntil ?? 0) - now)
  return { locked: remainingMs > 0, remainingMs }
}

export function registerFailure(attempts, now) {
  const count = (attempts?.count ?? 0) + 1
  if (count >= MAX_FAILURES) return { count: 0, lockedUntil: now + LOCK_MS }
  return { count, lockedUntil: attempts?.lockedUntil ?? 0 }
}
