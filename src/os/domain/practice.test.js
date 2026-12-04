import { describe, it, expect } from 'vitest'
import { practiceIdFor, isPracticeId, baseHotelId } from './practice'

describe('practice ids', () => {
  it('builds, detects and strips the practice suffix', () => {
    expect(practiceIdFor('demo')).toBe('demo__practice1')
    expect(practiceIdFor('demo', 2)).toBe('demo__practice2')
    expect(baseHotelId('demo__practice2')).toBe('demo')
    expect(baseHotelId('demo')).toBe('demo')
    expect(isPracticeId('demo')).toBe(false)
    expect(isPracticeId('demo__practice1')).toBe(true)
    expect(isPracticeId(null)).toBe(false)
  })
})
