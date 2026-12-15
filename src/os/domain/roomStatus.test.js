import { describe, it, expect } from 'vitest'
import { ROOM_STATUSES, statusLabel, canTransition, isAvailable } from './roomStatus'

describe('roomStatus', () => {
  it('has a text label for every status', () => {
    for (const s of ROOM_STATUSES) expect(statusLabel(s).length).toBeGreaterThan(0)
  })
  it('only vacant_clean and inspected are available', () => {
    expect(isAvailable('dirty')).toBe(false)
    expect(isAvailable('vacant_clean')).toBe(true)
    expect(isAvailable('inspected')).toBe(true)
    expect(isAvailable('occupied')).toBe(false)
  })
  it('enforces the transition table', () => {
    expect(canTransition('occupied', 'vacant_clean')).toBe(false)
    expect(canTransition('occupied', 'dirty')).toBe(true)
    expect(canTransition('dirty', 'cleaning')).toBe(true)
    expect(canTransition('dirty', 'out_of_order')).toBe(true)
    expect(canTransition('out_of_order', 'dirty')).toBe(true)
    expect(canTransition('cleaning', 'inspected')).toBe(true)
  })
})
