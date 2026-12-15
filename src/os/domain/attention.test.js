import { describe, it, expect } from 'vitest'
import { attentionItems } from './attention'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const TODAY = '2026-12-14'
const H = 3600000
const run = (o = {}) => attentionItems({ rooms: [], bookings: [], entries: [], auditEntries: [], now: NOW, today: TODAY, ...o })
const pay = (id, ageMs, extra = {}) => ({ id, kind: 'payment', method: 'transfer', amountKobo: 1000, bookingId: 'b1', clientAt: NOW - ageMs, ...extra })
const room = (id, status, updatedAgoMs = null) => ({ id, number: id, status, updatedAt: updatedAgoMs == null ? null : NOW - updatedAgoMs })
const booking = (id, roomId, arrival, departure, status = 'reserved') => ({ id, ref: 'FD-' + id, roomId, arrival, departure, status })

describe('attentionItems', () => {
  it('returns an empty list when everything is clear', () => {
    expect(run()).toEqual([])
    expect(run({
      rooms: [room('1', 'vacant_clean'), room('2', 'occupied')],
      bookings: [booking('a', '2', '2026-12-13', '2026-12-16', 'in_house')],
      entries: [pay('cashpay', 99 * H, { method: 'cash' })],
    })).toEqual([])
  })

  it('flags an unverified payment as normal, and high once older than 24h', () => {
    const items = run({ entries: [pay('new', 2 * H), pay('old', 25 * H)] })
    expect(items.map((i) => [i.id, i.severity, i.group, i.link])).toEqual([
      ['payment:old', 'high', 'financial', 'payments'],
      ['payment:new', 'normal', 'financial', 'payments'],
    ])
  })

  it('flags a disputed payment, and skips verified, rejected and reversed ones', () => {
    const entries = [
      pay('disp', H), { id: 'v1', kind: 'verification', targetId: 'disp', result: 'verified', clientAt: NOW },
      { id: 'v2', kind: 'verification', targetId: 'disp', result: 'rejected', clientAt: NOW },
      pay('ok', H), { id: 'v3', kind: 'verification', targetId: 'ok', result: 'verified', clientAt: NOW },
      pay('rej', H), { id: 'v4', kind: 'verification', targetId: 'rej', result: 'rejected', clientAt: NOW },
      pay('rev', H), { id: 'x', kind: 'reversal', targetId: 'rev', clientAt: NOW },
    ]
    const items = run({ entries })
    expect(items.map((i) => [i.id, i.titleKey])).toEqual([['payment:disp', 'attention.paymentDisputed']])
  })

  it('flags an open double booking as high', () => {
    const items = run({ bookings: [booking('a', 'r1', '2026-12-20', '2026-12-23'), booking('b', 'r1', '2026-12-21', '2026-12-24')] })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ group: 'reservation', severity: 'high', link: 'conflicts', titleKey: 'attention.conflict' })
  })

  it('flags an in-house stay past its departure date, never a checked-out one', () => {
    const items = run({
      bookings: [
        booking('over', 'r1', '2026-12-10', '2026-12-13', 'in_house'),
        booking('today', 'r2', '2026-12-12', '2026-12-14', 'in_house'),
        booking('gone', 'r3', '2026-12-10', '2026-12-13', 'checked_out'),
      ],
    })
    expect(items.map((i) => [i.id, i.severity, i.link])).toEqual([['overstay:over', 'high', 'stay/over']])
  })

  it('lists an out-of-order room as maintenance, normal', () => {
    const items = run({ rooms: [room('7', 'out_of_order', 3 * H)] })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ group: 'maintenance', severity: 'normal', link: 'board', params: { number: '7' } })
  })

  it('lists a room dirty for more than 4 hours only', () => {
    const items = run({ rooms: [room('1', 'dirty', 5 * H), room('2', 'dirty', 3 * H), room('3', 'dirty', null)] })
    expect(items.map((i) => i.id)).toEqual(['dirty:1'])
    expect(items[0]).toMatchObject({ group: 'housekeeping', params: { number: '1', hours: 5 } })
  })

  it('accepts a Firestore-style timestamp on a room', () => {
    const r = { id: '4', number: '4', status: 'dirty', updatedAt: { toMillis: () => NOW - 6 * H } }
    expect(run({ rooms: [r] })).toHaveLength(1)
  })

  it('lists a discount recorded in the last 24h as a staff item', () => {
    const a = (id, ago, extra = {}) => ({ id, action: 'discount_posted', bookingId: 'b1', clientAt: NOW - ago, summary: { amountKobo: 5000 }, ...extra })
    const items = run({ auditEntries: [a('d1', 2 * H), a('d2', 30 * H), { id: 'o', action: 'checked_in', clientAt: NOW }] })
    expect(items.map((i) => i.id)).toEqual(['discount:d1'])
    expect(items[0]).toMatchObject({ group: 'staff', severity: 'normal', link: 'stay/b1' })
    expect(items[0].params.amountKobo).toBe(5000)
  })

  it('puts items with an unknown start time last without breaking the order', () => {
    const items = run({
      rooms: [room('7', 'out_of_order', null), room('8', 'out_of_order', 2 * H), room('9', 'out_of_order', 1 * H)],
    })
    expect(items.map((i) => i.id)).toEqual(['ooo:8', 'ooo:9', 'ooo:7'])
  })

  it('skips a discount whose ledger entry was reversed', () => {
    const a = (id, entityId) => ({ id, action: 'discount_posted', entityId, bookingId: 'b1', clientAt: NOW - H, summary: { amountKobo: 5000 } })
    const entries = [{ id: 'led1', kind: 'discount', clientAt: NOW - H }, { id: 'rv', kind: 'reversal', targetId: 'led1', clientAt: NOW }]
    const items = run({ entries, auditEntries: [a('d1', 'led1'), a('d2', 'led2')] })
    expect(items.map((i) => i.id)).toEqual(['discount:d2'])
  })

  it('sorts high first, then oldest first', () => {
    const items = run({
      rooms: [room('7', 'out_of_order', 10 * H)],
      entries: [pay('new', 2 * H), pay('old', 30 * H), pay('older', 40 * H)],
      bookings: [booking('over', 'r1', '2026-12-10', '2026-12-13', 'in_house')],
    })
    expect(items.map((i) => i.id)).toEqual(['payment:older', 'payment:old', 'overstay:over', 'ooo:7', 'payment:new'])
  })

  describe('closed shift cash differences', () => {
    const shift = (id, counted, expected, agoMs, extra = {}) => ({ id, status: 'closed', countedCashKobo: counted, expectedCashKobo: expected, closedAt: NOW - agoMs, ...extra })

    it('flags a short count as high and an over count as normal', () => {
      const items = run({ shifts: [shift('s1', 9000, 10000, 2 * H), shift('s2', 11000, 10000, 3 * H)] })
      expect(items.map((i) => [i.id, i.severity, i.group, i.titleKey, i.params.amountKobo, i.link])).toEqual([
        ['shift:s1', 'high', 'financial', 'attention.shiftShort', 1000, 'shift'],
        ['shift:s2', 'normal', 'financial', 'attention.shiftOver', 1000, 'shift'],
      ])
    })

    it('ignores matching counts, open shifts, old shifts and shifts with missing numbers', () => {
      expect(run({
        shifts: [
          shift('ok', 10000, 10000, H),
          shift('open', 1, 2, H, { status: 'open' }),
          shift('old', 1, 2, 8 * 24 * H),
          shift('bad', undefined, 2, H),
        ],
      })).toEqual([])
    })
  })
})
