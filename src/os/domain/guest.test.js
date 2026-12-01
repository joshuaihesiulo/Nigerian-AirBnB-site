import { describe, it, expect } from 'vitest'
import { normalisePhone, guestIdFromPhone, missingFields } from './guest'

describe('guest', () => {
  it('normalises Nigerian numbers', () => {
    for (const raw of ['0803 123 4567', '+2348031234567', '2348031234567', '08031234567']) {
      expect(normalisePhone(raw)).toBe('2348031234567')
    }
    expect(normalisePhone('12345')).toBeNull()
    expect(normalisePhone('')).toBeNull()
    expect(normalisePhone(null)).toBeNull()
  })
  it('guestIdFromPhone prefixes p', () => {
    expect(guestIdFromPhone('08031234567')).toBe('p2348031234567')
    expect(guestIdFromPhone('x')).toBeNull()
  })
  it('missingFields lists empty required keys', () => {
    const fields = [{ key: 'name', required: true }, { key: 'address', required: false }]
    expect(missingFields(fields, { name: '  ' })).toEqual(['name'])
    expect(missingFields(fields, { name: 'Ada' })).toEqual([])
  })
})
