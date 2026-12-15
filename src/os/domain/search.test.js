import { describe, it, expect } from 'vitest'
import { foldText, searchBookings } from './search'

const rooms = [{ id: 'r101', number: '101' }, { id: 'r202', number: '202' }]
const b = (over) => ({
  id: 'b1', ref: 'FD-0007', guestName: 'Ada Obi', guestPhone: '2348031234567', roomId: 'r101',
  arrival: '2026-12-01', departure: '2026-12-03', status: 'in_house', ...over,
})

describe('foldText', () => {
  it('lower-cases and strips accents', () => {
    expect(foldText('  JOSÉ Ñandú ')).toBe('jose nandu')
    expect(foldText(null)).toBe('')
  })
})

describe('searchBookings', () => {
  const list = [
    b(),
    b({ id: 'b2', ref: 'FD-0008', guestName: 'José Álvarez', guestPhone: '2347098765432', roomId: 'r202', status: 'reserved' }),
    b({ id: 'b3', ref: 'FD-0009', guestName: 'Old Guest', guestPhone: null, roomId: 'r202', status: 'checked_out', arrival: '2026-11-01', departure: '2026-11-02' }),
  ]
  const ids = (q) => searchBookings(list, rooms, q).map((x) => x.id)

  it('finds by a phone typed with +234 when stored in the 0803 form', () => {
    const stored = [b({ guestPhone: '0803 123 4567' })]
    expect(searchBookings(stored, rooms, '+2348031234567').map((x) => x.id)).toEqual(['b1'])
    expect(searchBookings(stored, rooms, '08031234567').map((x) => x.id)).toEqual(['b1'])
  })

  it('finds by a partial phone of 4 or more digits, but not by fewer', () => {
    expect(ids('1234')).toEqual(['b1'])
    expect(ids('123')).toEqual([])
  })

  it('finds by ref, ignoring case', () => {
    expect(ids('fd-0007')).toEqual(['b1'])
    expect(ids('FD-0008')).toEqual(['b2'])
  })

  it('finds by guest name, ignoring case and accents', () => {
    expect(ids('jose')).toEqual(['b2'])
    expect(ids('ÁLVAREZ')).toEqual(['b2'])
    expect(ids('ada o')).toEqual(['b1'])
  })

  it('finds by room number (exact)', () => {
    expect(ids('101')).toEqual(['b1'])
    expect(ids('202')).toEqual(['b2', 'b3'])
  })

  it('puts active stays before closed ones', () => {
    expect(ids('202')[0]).toBe('b2')
  })

  it('returns nothing for a blank query', () => {
    expect(ids('   ')).toEqual([])
  })
})
