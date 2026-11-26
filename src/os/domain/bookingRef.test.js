import { describe, it, expect } from 'vitest'
import { nextBookingRef } from './bookingRef'

describe('nextBookingRef', () => {
  it('pads to 4 digits', () => {
    expect(nextBookingRef('A', 457)).toEqual({ ref: 'A-0457', counter: 458 })
  })
  it('widens past 9999', () => {
    expect(nextBookingRef('A', 10000).ref).toBe('A-10000')
  })
})
