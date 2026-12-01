import { describe, it, expect } from 'vitest'
import { nairaToKobo, formatNaira, sumKobo, parseNairaInput, koboToNairaText } from './money'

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

describe('parseNairaInput', () => {
  it('parses amounts, stripping commas and spaces', () => {
    expect(parseNairaInput('12,500')).toEqual({ ok: true, kobo: 1250000 })
    expect(parseNairaInput('12500.5')).toEqual({ ok: true, kobo: 1250050 })
    expect(parseNairaInput(' 800 ')).toEqual({ ok: true, kobo: 80000 })
  })
  it('reports errors', () => {
    expect(parseNairaInput('')).toEqual({ ok: false, error: 'empty' })
    expect(parseNairaInput('-5')).toEqual({ ok: false, error: 'negative' })
    expect(parseNairaInput('abc')).toEqual({ ok: false, error: 'invalid' })
    expect(parseNairaInput('1.234')).toEqual({ ok: false, error: 'invalid' })
  })
  it('writes kobo as editable naira text', () => {
    expect(koboToNairaText(1500000)).toBe('15000')
    expect(koboToNairaText(1200050)).toBe('12000.50')
    expect(koboToNairaText(0)).toBe('0')
    expect(parseNairaInput(koboToNairaText(1200050))).toEqual({ ok: true, kobo: 1200050 })
  })
})
