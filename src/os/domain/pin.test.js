import { describe, it, expect } from 'vitest'
import { hashPin, verifyPin, lockoutState, registerFailure } from './pin'

describe('pin', () => {
  const salt = 'abc123'
  it('verifies correct pin and rejects wrong', async () => {
    const hash = await hashPin('1234', salt)
    expect(await verifyPin('1234', salt, hash)).toBe(true)
    expect(await verifyPin('1235', salt, hash)).toBe(false)
  })
  it('locks after 5 failures for up to 60s', () => {
    const now = 1000000
    let a = { count: 0, lockedUntil: 0 }
    for (let i = 0; i < 4; i++) a = registerFailure(a, now)
    expect(lockoutState(a, now).locked).toBe(false)
    a = registerFailure(a, now)
    const s = lockoutState(a, now)
    expect(s.locked).toBe(true)
    expect(s.remainingMs).toBeLessThanOrEqual(60000)
    expect(lockoutState(a, now + 60001).locked).toBe(false)
  })
})
