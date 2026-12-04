import { describe, it, expect } from 'vitest'
import { auditEntry, filterAudit } from './audit'

describe('auditEntry', () => {
  it('omits undefined fields', () => {
    const e = auditEntry('checked_in', { entity: 'booking', entityId: 'b1', bookingId: 'b1' })
    expect(e).toEqual({ action: 'checked_in', entity: 'booking', entityId: 'b1', bookingId: 'b1' })
    expect('roomId' in e).toBe(false)
  })
})

describe('filterAudit', () => {
  const at = (s) => Date.parse(s)
  const list = [
    { id: 'a', bookingId: 'b1', roomId: 'r1', staffId: 's1', clientAt: at('2026-12-02T10:00:00Z') },
    { id: 'b', bookingId: 'b2', roomId: 'r2', staffId: 's2', clientAt: at('2026-12-02T12:00:00Z') },
    { id: 'c', bookingId: 'b1', roomId: 'r1', staffId: 's1', clientAt: at('2026-12-03T10:00:00Z') },
  ]
  it('sorts newest first', () => {
    expect(filterAudit(list).map((e) => e.id)).toEqual(['c', 'b', 'a'])
  })
  it('filters by booking, room and staff', () => {
    expect(filterAudit(list, { bookingId: 'b1' }).map((e) => e.id)).toEqual(['c', 'a'])
    expect(filterAudit(list, { roomId: 'r2' }).map((e) => e.id)).toEqual(['b'])
    expect(filterAudit(list, { staffId: 's2' }).map((e) => e.id)).toEqual(['b'])
  })
  it('filters by Lagos day', () => {
    expect(filterAudit(list, { day: '2026-12-02' }).map((e) => e.id)).toEqual(['b', 'a'])
    // 23:30Z on the 2nd is 00:30 on the 3rd in Lagos
    const late = [{ id: 'x', clientAt: at('2026-12-02T23:30:00Z') }]
    expect(filterAudit(late, { day: '2026-12-03' })).toHaveLength(1)
    expect(filterAudit(late, { day: '2026-12-02' })).toHaveLength(0)
  })
})
