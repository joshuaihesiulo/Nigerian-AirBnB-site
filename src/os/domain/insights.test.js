import { describe, it, expect } from 'vitest'
import {
  occupancyByWeekday, revenueByDay, compareToSameWeekday, weekdayPattern, staffActivity, historyDays, weekdayOf, revenueByRoomType,
} from './insights'
import { lagosDayStartMs } from './dates'

// 2026-12-14 is a Monday.
const TODAY = '2026-12-14'
const at = (day, hh = 12) => lagosDayStartMs(day) + hh * 3600000
const rooms = (n, status = 'vacant_clean') => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, number: String(i), status }))
const stay = (id, roomId, arrival, departure, status = 'checked_out') => ({ id, roomId, arrival, departure, status })
const pay = (id, day, amountKobo, extra = {}) => ({ id, kind: 'payment', method: 'transfer', amountKobo, clientAt: at(day), ...extra })

describe('weekdayOf', () => {
  it('is Monday = 0', () => {
    expect(weekdayOf('2026-12-14')).toBe(0)
    expect(weekdayOf('2026-12-20')).toBe(6)
  })
})

describe('occupancyByWeekday', () => {
  it('gives 7 empty entries with null percent for an empty hotel', () => {
    const out = occupancyByWeekday([], [], { today: TODAY })
    expect(out).toHaveLength(7)
    for (const w of out) expect(w).toMatchObject({ occupiedNights: 0, availableNights: 0, percent: null, observedDays: 0 })
  })

  it('shows 0 percent, not NaN, when every room is out of order', () => {
    const b = [stay('b1', 'r0', '2026-11-01', '2026-12-10')]
    const out = occupancyByWeekday(b, rooms(2, 'out_of_order'), { today: TODAY })
    for (const w of out) expect(w.percent).toBe(0)
  })

  it('counts a full 4 weeks for one room occupied every night', () => {
    const b = [stay('b1', 'r0', '2026-11-01', '2026-12-14')]
    const out = occupancyByWeekday(b, rooms(2), { today: TODAY })
    for (const w of out) {
      expect(w.observedDays).toBe(4)
      expect(w.percent).toBe(50)
    }
  })

  it('counts nights of stays that span midnight and month end', () => {
    // r0: nights of 30 Nov and 1 Dec (departs the morning of 2 Dec). r1: night of 20 Nov only.
    const b = [stay('b1', 'r0', '2026-11-30', '2026-12-02'), stay('b0', 'r1', '2026-11-20', '2026-11-21')]
    const out = occupancyByWeekday(b, rooms(2), { today: TODAY })
    expect(out.reduce((s, w) => s + w.occupiedNights, 0)).toBe(3)
  })

  it('ignores cancelled, no-show and reserved stays', () => {
    const b = [
      stay('a', 'r0', '2026-11-01', '2026-12-14', 'cancelled'),
      stay('b', 'r0', '2026-11-01', '2026-12-14', 'no_show'),
      stay('c', 'r0', '2026-11-01', '2026-12-14', 'reserved'),
    ]
    const out = occupancyByWeekday(b, rooms(1), { today: TODAY })
    expect(out.every((w) => w.occupiedNights === 0 && w.observedDays === 0)).toBe(true)
  })

  it('gives null percent for a weekday observed fewer than 3 times', () => {
    // History starts Sat 2026-12-05, so the window is 5..13 Dec: Saturday and Sunday twice, Monday once.
    const b = [stay('b1', 'r0', '2026-12-05', '2026-12-13')]
    const out = occupancyByWeekday(b, rooms(1), { today: TODAY })
    expect(out[5].observedDays).toBe(2)
    expect(out[5].percent).toBeNull()
    expect(out[0].percent).toBeNull()
  })

  it('does not count a room twice when a double booking overlaps', () => {
    const b = [stay('a', 'r0', '2026-11-01', '2026-12-14'), stay('b', 'r0', '2026-11-01', '2026-12-14', 'in_house')]
    const out = occupancyByWeekday(b, rooms(1), { today: TODAY })
    for (const w of out) expect(w.percent).toBe(100)
  })
})

describe('historyDays', () => {
  it('is 0 with no stays and counts days from the first stay', () => {
    expect(historyDays([], TODAY)).toBe(0)
    expect(historyDays([stay('a', 'r0', '2026-12-04', '2026-12-05')], TODAY)).toBe(10)
  })
})

describe('historyDays staleness', () => {
  it('is 0 when no stay touches the last 14 days, even with older history', () => {
    expect(historyDays([stay('a', 'r0', '2026-09-01', '2026-09-05')], TODAY)).toBe(0)
  })

  it('counts from the first stay when one is recent', () => {
    const b = [stay('a', 'r0', '2026-09-01', '2026-09-05'), stay('b', 'r0', '2026-12-10', '2026-12-12')]
    expect(historyDays(b, TODAY)).toBe(104)
  })
})

describe('revenueByDay', () => {
  it('counts a disputed payment with reported money, not verified', () => {
    const entries = [
      pay('d', '2026-12-13', 300),
      { id: 'v1', kind: 'verification', targetId: 'd', result: 'verified', clientAt: at('2026-12-13') },
      { id: 'v2', kind: 'verification', targetId: 'd', result: 'rejected', clientAt: at('2026-12-13') },
    ]
    const day = revenueByDay(entries, { today: TODAY }).find((r) => r.date === '2026-12-13')
    expect(day).toEqual({ date: '2026-12-13', verifiedKobo: 0, reportedKobo: 300 })
  })

  it('returns 14 zero days for an empty ledger, oldest first', () => {
    const out = revenueByDay([], { today: TODAY })
    expect(out).toHaveLength(14)
    expect(out[0].date).toBe('2026-12-01')
    expect(out[13].date).toBe(TODAY)
    expect(out.every((r) => r.verifiedKobo === 0 && r.reportedKobo === 0)).toBe(true)
  })

  it('keeps verified and reported apart and excludes reversed and rejected money', () => {
    const entries = [
      pay('cash', '2026-12-13', 100, { method: 'cash' }),
      pay('tr', '2026-12-13', 200),
      pay('tv', '2026-12-13', 400),
      { id: 'v1', kind: 'verification', targetId: 'tv', result: 'verified', clientAt: at('2026-12-13') },
      pay('rej', '2026-12-13', 800),
      { id: 'v2', kind: 'verification', targetId: 'rej', result: 'rejected', clientAt: at('2026-12-13') },
      pay('rev', '2026-12-13', 1600),
      { id: 'x1', kind: 'reversal', targetId: 'rev', clientAt: at('2026-12-13') },
      { id: 'ch', kind: 'charge', amountKobo: 5000, clientAt: at('2026-12-13') },
    ]
    const day = revenueByDay(entries, { today: TODAY }).find((r) => r.date === '2026-12-13')
    expect(day).toEqual({ date: '2026-12-13', verifiedKobo: 500, reportedKobo: 200 })
  })

  it('uses the Lagos day: 23:30 Lagos stays on that day', () => {
    const e = pay('late', '2026-12-13', 100, { clientAt: lagosDayStartMs('2026-12-13') + 23.5 * 3600000 })
    const out = revenueByDay([e], { today: TODAY })
    expect(out.find((r) => r.date === '2026-12-13').reportedKobo).toBe(100)
    expect(out.find((r) => r.date === TODAY).reportedKobo).toBe(0)
  })

  it('ignores payments outside the window', () => {
    const out = revenueByDay([pay('old', '2026-11-01', 100)], { today: TODAY })
    expect(out.every((r) => r.reportedKobo === 0)).toBe(true)
  })
})

describe('compareToSameWeekday', () => {
  it('has a null change when last week had no money', () => {
    expect(compareToSameWeekday([pay('a', TODAY, 500)], { today: TODAY })).toEqual({ todayKobo: 500, lastWeekKobo: 0, changePercent: null })
  })

  it('computes a whole-number change against the same weekday last week', () => {
    const entries = [pay('a', TODAY, 1500), pay('b', '2026-12-07', 1000), pay('c', '2026-12-08', 9999)]
    expect(compareToSameWeekday(entries, { today: TODAY })).toEqual({ todayKobo: 1500, lastWeekKobo: 1000, changePercent: 50 })
  })

  it('is all zero and null with nothing recorded', () => {
    expect(compareToSameWeekday([], { today: TODAY })).toEqual({ todayKobo: 0, lastWeekKobo: 0, changePercent: null })
  })
})

describe('weekdayPattern', () => {
  const week = (percents) => percents.map((percent, weekday) => ({ weekday, percent, observedDays: 4, occupiedNights: 0, availableNights: 0 }))

  it('is insufficient under 14 days, with the days still needed', () => {
    expect(weekdayPattern(week([50, 50, 50, 50, 90, 50, 50]), { historyDays: 9 })).toEqual({ kind: 'insufficient', neededDays: 5 })
  })

  it('is insufficient when any weekday has no percent, even with long history', () => {
    const w = week([50, 50, 50, 50, 90, null, 50])
    expect(weekdayPattern(w, { historyDays: 15 }).kind).toBe('insufficient')
  })

  it('is flat when the gap is under 10 points', () => {
    expect(weekdayPattern(week([50, 55, 52, 50, 58, 50, 50]), { historyDays: 28 })).toEqual({ kind: 'flat' })
  })

  it('names the busiest and quietest weekday', () => {
    expect(weekdayPattern(week([40, 50, 50, 50, 90, 70, 20]), { historyDays: 28 })).toEqual({
      kind: 'pattern', busiest: 4, quietest: 6, busiestPercent: 90, quietestPercent: 20,
    })
  })

  it('is flat, not a silent pick, when the busiest weekday is tied', () => {
    expect(weekdayPattern(week([90, 50, 60, 50, 90, 70, 20]), { historyDays: 28 })).toEqual({ kind: 'flat' })
  })

  it('is flat when the quietest weekday is tied', () => {
    expect(weekdayPattern(week([20, 50, 60, 20, 90, 70, 40]), { historyDays: 28 })).toEqual({ kind: 'flat' })
  })

  it('treats a gap of exactly 10 as a pattern', () => {
    expect(weekdayPattern(week([50, 52, 54, 56, 60, 58, 55]), { historyDays: 28 }).kind).toBe('pattern')
  })
})

describe('staffActivity', () => {
  const a = (staffId, action, day, hh = 12) => ({ id: staffId + action + day + hh, staffId, action, clientAt: at(day, hh) })

  it('is empty with no audit entries', () => {
    expect(staffActivity([], { today: TODAY })).toEqual([])
  })

  it('counts actions per staff in the last 7 Lagos days, most active first', () => {
    const entries = [
      a('s1', 'checked_in', TODAY), a('s1', 'checked_in', '2026-12-10'), a('s1', 'payment_recorded', '2026-12-09'),
      a('s2', 'checked_out', TODAY),
      a('s2', 'checked_out', '2026-12-07'),
    ]
    const out = staffActivity(entries, { today: TODAY, staffNames: { s1: 'Ada' } })
    expect(out).toEqual([
      { staffId: 's1', staffName: 'Ada', actions: 3, byAction: { checked_in: 2, payment_recorded: 1 } },
      { staffId: 's2', staffName: 's2', actions: 1, byAction: { checked_out: 1 } },
    ])
  })

  it('includes the first day of the window and skips entries without a staff id', () => {
    const entries = [a('s1', 'x', '2026-12-08', 0), { id: 'n', action: 'x', clientAt: at(TODAY) }]
    expect(staffActivity(entries, { today: TODAY })).toHaveLength(1)
  })
})

describe('revenueByRoomType', () => {
  const types = [{ id: 't1', name: 'Standard' }, { id: 't2', name: 'Deluxe' }]
  const rms = [{ id: 'r1', typeId: 't1' }, { id: 'r2', typeId: 't2' }, { id: 'r3' }]
  const bks = [
    { id: 'b1', roomId: 'r1' }, { id: 'b2', roomId: 'r2' }, { id: 'b3', roomId: 'r3' }, { id: 'b4', roomId: 'gone' },
  ]
  const run = (entries) => revenueByRoomType(entries, bks, rms, types, { today: TODAY })

  it('is empty with no payments', () => {
    expect(run([])).toEqual([])
  })

  it('groups verified and reported money by room type, biggest first', () => {
    const out = run([
      pay('p1', TODAY, 5000, { bookingId: 'b1', method: 'cash' }),
      pay('p2', TODAY, 20000, { bookingId: 'b2', method: 'cash' }),
      pay('p3', '2026-12-10', 3000, { bookingId: 'b1' }),
    ])
    expect(out.map((r) => [r.typeId, r.name, r.verifiedKobo, r.reportedKobo])).toEqual([
      ['t2', 'Deluxe', 20000, 0],
      ['t1', 'Standard', 5000, 3000],
    ])
  })

  it('puts money with no known room type in one unassigned row', () => {
    const out = run([
      pay('p1', TODAY, 1000, { bookingId: 'b3', method: 'cash' }),
      pay('p2', TODAY, 2000, { bookingId: 'b4', method: 'cash' }),
      pay('p3', TODAY, 4000, { method: 'cash' }),
    ])
    expect(out).toEqual([{ typeId: null, name: null, verifiedKobo: 7000, reportedKobo: 0 }])
  })

  it('leaves out reversed payments and payments outside the window', () => {
    const out = run([
      pay('p1', TODAY, 5000, { bookingId: 'b1', method: 'cash' }),
      { id: 'rev', kind: 'reversal', targetId: 'p1', amountKobo: 5000, clientAt: at(TODAY) },
      pay('old', '2026-10-01', 9000, { bookingId: 'b2', method: 'cash' }),
    ])
    expect(out).toEqual([])
  })
})
