import { describe, it, expect } from 'vitest'
import { metricsSummary } from './metrics'

describe('metricsSummary', () => {
  it('aggregates two devices over two days', () => {
    const s = metricsSummary([
      { day: '2026-12-01', deviceId: 'a', checkIns: 2, checkInMsTotal: 240000, offlineMs: 60000, offlineSpells: 1, hotelNowOpens: 3 },
      { day: '2026-12-01', deviceId: 'b', checkIns: 1, checkInMsTotal: 60000, hotelNowOpens: 1 },
      { day: '2026-12-02', deviceId: 'a', checkIns: 1, checkInMsTotal: 0, offlineMs: 120000, offlineSpells: 2, hotelNowOpens: 4 },
    ])
    expect(s.checkIns).toBe(4)
    expect(s.avgCheckInSeconds).toBe(75)
    expect(s.offlineMinutes).toBe(3)
    expect(s.offlineSpells).toBe(3)
    expect(s.days).toBe(2)
    expect(s.hotelNowOpensPerDay).toBe(4)
  })

  it('gives zeros and a null average for no data, never NaN', () => {
    expect(metricsSummary([])).toEqual({
      checkIns: 0, avgCheckInSeconds: null, offlineMinutes: 0, offlineSpells: 0, hotelNowOpensPerDay: 0, days: 0,
    })
    expect(metricsSummary(undefined).days).toBe(0)
  })

  it('ignores missing or non-numeric counters', () => {
    const s = metricsSummary([{ day: '2026-12-01', checkIns: 'x', hotelNowOpens: null }])
    expect(s.checkIns).toBe(0)
    expect(s.avgCheckInSeconds).toBeNull()
    expect(s.days).toBe(1)
    expect(s.hotelNowOpensPerDay).toBe(0)
  })
})
