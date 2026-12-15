import { describe, it, expect } from 'vitest'
import { lagosToday, addDays, nightsBetween, eachNight, lagosDayStartMs, lagosDayEndMs } from './dates'

describe('dates', () => {
  it('lagosToday uses Africa/Lagos (UTC+1)', () => {
    expect(lagosToday(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02')
    expect(lagosToday(new Date('2026-12-01T22:59:00Z'))).toBe('2026-12-01')
  })
  it('addDays crosses month, year and leap day', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30')
  })
  it('nightsBetween counts nights, 0 when not after arrival', () => {
    expect(nightsBetween('2026-12-01', '2026-12-04')).toBe(3)
    expect(nightsBetween('2026-12-04', '2026-12-04')).toBe(0)
    expect(nightsBetween('2026-12-04', '2026-12-01')).toBe(0)
  })
  it('eachNight is arrival inclusive, departure exclusive', () => {
    expect(eachNight('2026-12-01', '2026-12-03')).toEqual(['2026-12-01', '2026-12-02'])
    expect(eachNight('2026-12-03', '2026-12-03')).toEqual([])
  })
  it('lagos day start and end in ms', () => {
    expect(lagosDayStartMs('2026-12-02')).toBe(Date.parse('2026-12-01T23:00:00Z'))
    expect(lagosDayEndMs('2026-12-02')).toBe(lagosDayStartMs('2026-12-02') + 86400000)
  })
})
