import { describe, it, expect } from 'vitest'
import { dailyMoney, shiftTotals, expectedCashKobo, hotelNow } from './summary'

const H = 3600000
const pay = (id, method, amountKobo, clientAt, deviceId = 'd1') => ({
  id, kind: 'payment', method, amountKobo, clientAt, deviceId, bookingId: 'b1',
})
const rev = (id, targetId, amountKobo, clientAt) => ({ id, kind: 'reversal', targetId, amountKobo, clientAt })
const ver = (id, targetId, result) => ({ id, kind: 'verification', targetId, result, clientAt: 5 })
const W = { fromMs: 1000, toMs: 100000 }

describe('dailyMoney', () => {
  it('splits verified cash and reported transfer', () => {
    const e = [pay('p1', 'cash', 500000, 2000), pay('p2', 'transfer', 2000000, 3000)]
    const r = dailyMoney(e, W)
    expect(r.byMethod.cash.verifiedKobo).toBe(500000)
    expect(r.byMethod.transfer.reportedKobo).toBe(2000000)
    expect(r.verifiedKobo).toBe(500000)
    expect(r.reportedKobo).toBe(2000000)
  })
  it('a verification moves the transfer to verified', () => {
    const e = [pay('p2', 'transfer', 2000000, 3000), ver('v1', 'p2', 'verified')]
    expect(dailyMoney(e, W).byMethod.transfer.verifiedKobo).toBe(2000000)
  })
  it('excludes reversed payments and payments outside the window', () => {
    const e = [pay('p1', 'cash', 500, 2000), rev('r1', 'p1', 500, 2500), pay('p3', 'cash', 900, 999999)]
    const r = dailyMoney(e, W)
    expect(r.verifiedKobo).toBe(0)
    expect(r.reportedKobo).toBe(0)
  })
  it('empty input is all zeros', () => {
    const r = dailyMoney([], W)
    expect(r.verifiedKobo + r.reportedKobo + r.rejectedKobo).toBe(0)
    expect(r.byMethod.pos).toEqual({ verifiedKobo: 0, reportedKobo: 0 })
  })
})

describe('shiftTotals', () => {
  const win = { deviceId: 'd1', fromMs: 1000, toMs: 100000 }
  it('payment and its reversal in the same shift cancel', () => {
    const e = [pay('p1', 'cash', 500000, 2000), rev('r1', 'p1', 500000, 3000)]
    const t = shiftTotals(e, win)
    expect(t.cashReceivedKobo).toBe(500000)
    expect(t.cashReversedKobo).toBe(500000)
    expect(expectedCashKobo(1000000, t)).toBe(1000000)
  })
  it('an earlier cash payment reversed now reduces expected cash', () => {
    const e = [pay('p1', 'cash', 500000, 10), rev('r1', 'p1', 500000, 3000)]
    const t = shiftTotals(e, win)
    expect(t.cashReceivedKobo).toBe(0)
    expect(t.cashReversedKobo).toBe(500000)
  })
  it('ignores other devices', () => {
    const t = shiftTotals([pay('p1', 'cash', 500, 2000, 'd2')], win)
    expect(t.cashReceivedKobo).toBe(0)
    expect(t.unverifiedIds).toEqual([])
  })
  it('uses the time window across Lagos midnight', () => {
    const from = Date.parse('2026-12-01T22:30:00Z')
    const to = Date.parse('2026-12-02T00:30:00Z')
    const e = [pay('p1', 'cash', 100, from + 1000), pay('p2', 'cash', 200, to - 1000)]
    expect(shiftTotals(e, { deviceId: 'd1', fromMs: from, toMs: to }).cashReceivedKobo).toBe(300)
  })
  it('lists only reported or disputed payments as unverified', () => {
    const e = [pay('p1', 'transfer', 100, 2000), pay('p2', 'cash', 100, 2000), pay('p3', 'transfer', 100, 2000), ver('v', 'p3', 'verified')]
    expect(shiftTotals(e, win).unverifiedIds).toEqual(['p1'])
  })
  it('expectedCashKobo adds received and subtracts reversed', () => {
    expect(expectedCashKobo(1000000, { cashReceivedKobo: 300, cashReversedKobo: 100 })).toBe(1000200)
  })
})

describe('hotelNow', () => {
  const now = Date.parse('2026-12-02T12:00:00Z')
  const base = { bookings: [], entries: [], devices: [], now, today: '2026-12-02' }
  const room = (i, status, extra = {}) => ({ id: 'r' + i, number: String(i), status, ...extra })
  it('occupancy excludes out of order rooms', () => {
    const rooms = [
      ...[1, 2, 3, 4].map((i) => room(i, 'occupied')),
      room(5, 'out_of_order'), room(6, 'out_of_order'),
      ...[7, 8, 9, 10].map((i) => room(i, 'vacant_clean')),
    ]
    const r = hotelNow({ ...base, rooms })
    expect(r.occupancy).toEqual({ occupied: 4, sellable: 8, percent: 50 })
    expect(r.roomsByStatus.occupied).toBe(4)
  })
  it('zero rooms gives zero percent, no NaN', () => {
    const r = hotelNow({ ...base, rooms: [] })
    expect(r.occupancy.percent).toBe(0)
    expect(r.lastHeardMs).toBeNull()
    expect(r.money.verifiedKobo).toBe(0)
    expect(r.unverified).toEqual({ count: 0, oldestAgeMs: 0 })
  })
  it('lists dirty rooms with time since', () => {
    const r = hotelNow({ ...base, rooms: [room(1, 'dirty', { updatedAt: now - 3 * H }), room(2, 'dirty', { updatedAt: { toMillis: () => now - H } })] })
    expect(r.dirtyRooms.find((d) => d.id === 'r1').sinceMs).toBe(now - 3 * H)
    expect(r.dirtyRooms.find((d) => d.id === 'r2').sinceMs).toBe(now - H)
  })
  it('counts overlapping bookings as a conflict', () => {
    const b = (id) => ({ id, roomId: 'r1', status: 'reserved', arrival: '2026-12-02', departure: '2026-12-04' })
    expect(hotelNow({ ...base, rooms: [room(1, 'vacant_clean')], bookings: [b('a'), b('b')] }).conflicts).toBe(1)
  })
  it('counts unverified payments and sorts devices', () => {
    const entries = [pay('p1', 'transfer', 100, now - 2 * H)]
    const devices = [{ id: 'a', label: 'A', lastSeenMs: now - 10 * 60000 }, { id: 'b', label: 'B', lastSeenMs: now - 60000 }, { id: 'c', label: 'C', lastSeenMs: null }]
    const r = hotelNow({ ...base, rooms: [], entries, devices })
    expect(r.unverified).toEqual({ count: 1, oldestAgeMs: 2 * H })
    expect(r.devices.map((d) => d.id)).toEqual(['b', 'a', 'c'])
    expect(r.lastHeardMs).toBe(now - 60000)
    expect(r.devices[0].ageMs).toBe(60000)
  })
})
