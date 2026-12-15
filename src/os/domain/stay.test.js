import { describe, it, expect } from 'vitest'
import {
  BOOKING_STATUSES, ACTIVE_STATUSES, canBookingTransition,
  overlaps, isRoomFree, findConflicts, bookingsForDay,
} from './stay'

const b = (id, roomId, arrival, departure, status = 'reserved') => ({ id, roomId, arrival, departure, status })

describe('stay', () => {
  it('exposes statuses', () => {
    expect(BOOKING_STATUSES).toEqual(['reserved', 'in_house', 'checked_out', 'cancelled', 'no_show'])
    expect(ACTIVE_STATUSES).toEqual(['reserved', 'in_house'])
  })
  it('transitions', () => {
    expect(canBookingTransition('reserved', 'in_house')).toBe(true)
    expect(canBookingTransition('checked_out', 'in_house')).toBe(false)
    expect(canBookingTransition('in_house', 'cancelled')).toBe(false)
    expect(canBookingTransition('in_house', 'checked_out')).toBe(true)
    expect(canBookingTransition('reserved', 'no_show')).toBe(true)
  })
  it('back-to-back stays do not overlap', () => {
    expect(overlaps(b('A', '101', '2026-12-01', '2026-12-03'), b('B', '101', '2026-12-03', '2026-12-05'))).toBe(false)
    expect(overlaps(b('A', '101', '2026-12-01', '2026-12-04'), b('B', '101', '2026-12-03', '2026-12-05'))).toBe(true)
  })
  it('isRoomFree counts only active bookings and honours ignoreId', () => {
    const list = [
      b('c', '101', '2026-12-01', '2026-12-05', 'cancelled'),
      b('n', '101', '2026-12-01', '2026-12-05', 'no_show'),
      b('o', '101', '2026-12-01', '2026-12-05', 'checked_out'),
    ]
    expect(isRoomFree(list, '101', '2026-12-02', '2026-12-03')).toBe(true)
    const active = [...list, b('a', '101', '2026-12-02', '2026-12-04')]
    expect(isRoomFree(active, '101', '2026-12-03', '2026-12-05')).toBe(false)
    expect(isRoomFree(active, '101', '2026-12-03', '2026-12-05', 'a')).toBe(true)
    expect(isRoomFree(active, '102', '2026-12-03', '2026-12-05')).toBe(true)
  })
  it('findConflicts returns each pair once, sorted', () => {
    const list = [b('x', '101', '2026-12-02', '2026-12-04'), b('y', '101', '2026-12-01', '2026-12-03')]
    const out = findConflicts(list)
    expect(out).toHaveLength(1)
    expect(out[0].roomId).toBe('101')
    expect(out[0].a.id).toBe('y')
    expect(out[0].b.id).toBe('x')
    expect(findConflicts([b('x', '101', '2026-12-01', '2026-12-04'), b('y', '102', '2026-12-01', '2026-12-04')])).toEqual([])
    expect(findConflicts([b('x', '101', '2026-12-01', '2026-12-04'), b('y', '101', '2026-12-01', '2026-12-04', 'cancelled')])).toEqual([])
  })
  it('bookingsForDay splits arrivals, in house, departures', () => {
    const list = [
      b('r1', '1', '2026-12-01', '2026-12-03'),
      b('r2', '2', '2026-12-02', '2026-12-03'),
      b('h1', '3', '2026-11-29', '2026-12-01', 'in_house'),
      b('h2', '4', '2026-11-29', '2026-12-05', 'in_house'),
    ]
    const d = bookingsForDay(list, '2026-12-01')
    expect(d.arrivals.map((x) => x.id)).toEqual(['r1'])
    expect(d.inHouse.map((x) => x.id)).toEqual(['h1', 'h2'])
    expect(d.departures.map((x) => x.id)).toEqual(['h1'])
  })
})
