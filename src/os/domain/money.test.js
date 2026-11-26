import { describe, it, expect } from 'vitest'
import { nairaToKobo, formatNaira, sumKobo } from './money'

describe('money', () => {
  it('formats whole and fractional naira', () => {
    expect(formatNaira(1250000)).toBe('₦12,500')
    expect(formatNaira(1250050)).toBe('₦12,500.50')
  })
  it('converts naira to kobo, rounding half up', () => {
    expect(nairaToKobo(12.5)).toBe(1250)
    expect(nairaToKobo(0.005)).toBe(1)
  })
  it('throws on NaN or negative', () => {
    expect(() => nairaToKobo(-1)).toThrow()
    expect(() => nairaToKobo(NaN)).toThrow()
  })
  it('sums kobo', () => {
    expect(sumKobo([100, 250, 50])).toBe(400)
    expect(sumKobo([])).toBe(0)
  })
})
