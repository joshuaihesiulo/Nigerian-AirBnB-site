import { describe, it, expect } from 'vitest'
import { nextBookingRef, reconcileCounter } from './bookingRef'

describe('nextBookingRef', () => {
  it('pads to 4 digits', () => {
    expect(nextBookingRef('A', 457)).toEqual({ ref: 'A-0457', counter: 458 })
  })
  it('widens past 9999', () => {
    expect(nextBookingRef('A', 10000).ref).toBe('A-10000')
  })
})

describe('reconcileCounter', () => {
  it('uses the highest seen ref when the stored counter is behind', () => {
    expect(reconcileCounter('FD', ['FD-0007', 'XX-0099'], 3)).toBe(8)
  })
  it('keeps the stored counter when ahead, and never goes below 1', () => {
    expect(reconcileCounter('FD', ['FD-0002'], 10)).toBe(10)
    expect(reconcileCounter('FD', [], 0)).toBe(1)
  })
})
