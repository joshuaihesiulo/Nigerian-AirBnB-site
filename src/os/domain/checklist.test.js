import { describe, it, expect } from 'vitest'
import { CHECKLIST_ITEMS, checklistStatus, paperCheckResult } from './checklist'

const full = {
  rooms: [{ id: 'r1' }],
  roomTypes: [{ id: 't1', rateKobo: 1000000 }],
  settingsSaved: true,
  staffCount: 2,
  deviceCount: 1,
  bookingCount: 1,
  manual: {},
}
const done = (input, key) => checklistStatus(input).find((i) => i.key === key).done

describe('CHECKLIST_ITEMS', () => {
  it('lists the auto items then the six manual items', () => {
    expect(CHECKLIST_ITEMS.filter((i) => i.auto).map((i) => i.key)).toEqual(['rooms', 'rates', 'fields', 'staff', 'devices', 'testCheckIn'])
    expect(CHECKLIST_ITEMS.filter((i) => !i.auto).map((i) => i.key)).toEqual(['practiceTried', 'exportTest', 'outageDrill', 'promisesSigned', 'cheatSheet', 'supportLine'])
  })
})

describe('checklistStatus', () => {
  it('is all auto-done for a set-up hotel', () => {
    expect(checklistStatus(full).filter((i) => i.auto).every((i) => i.done)).toBe(true)
  })
  it('zero rooms leaves rooms not done', () => {
    expect(done({ ...full, rooms: [] }, 'rooms')).toBe(false)
  })
  it('a room type with rateKobo 0 leaves rates not done; no room types is not done', () => {
    expect(done({ ...full, roomTypes: [{ rateKobo: 0 }] }, 'rates')).toBe(false)
    expect(done({ ...full, roomTypes: [] }, 'rates')).toBe(false)
  })
  it('one staff member leaves staff not done', () => {
    expect(done({ ...full, staffCount: 1 }, 'staff')).toBe(false)
  })
  it('the manual map sets only manual items', () => {
    const out = checklistStatus({ ...full, rooms: [], manual: { exportTest: true, rooms: true } })
    expect(out.find((i) => i.key === 'exportTest').done).toBe(true)
    expect(out.find((i) => i.key === 'rooms').done).toBe(false)
    expect(out.find((i) => i.key === 'outageDrill').done).toBe(false)
  })
  it('an empty hotel does not crash and nothing is done', () => {
    expect(checklistStatus({}).filter((i) => i.done)).toEqual([])
  })
})

describe('paperCheckResult', () => {
  it('equal numbers match', () => {
    expect(paperCheckResult({ paperGuests: 3, paperCashKobo: 100, systemGuests: 3, systemCashKobo: 100 })).toEqual({ guestDiff: 0, cashDiffKobo: 0, matches: true })
  })
  it('paper cash 50,000 against system 45,000', () => {
    const r = paperCheckResult({ paperGuests: 3, paperCashKobo: 5000000, systemGuests: 3, systemCashKobo: 4500000 })
    expect(r.cashDiffKobo).toBe(500000)
    expect(r.matches).toBe(false)
  })
})
