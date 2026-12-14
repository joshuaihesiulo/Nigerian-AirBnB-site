import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], nextId: 0, docs: {}, ledger: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' }, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../firebase/refs', () => {
  const d = (path) => ({ path, id: path.split('/').pop() })
  return {
    bookingsCol: (hid) => ({ path: `hotels/${hid}/bookings` }),
    bookingDoc: (hid, id) => d(`hotels/${hid}/bookings/${id}`),
    bookingEventsCol: (hid, id) => ({ path: `hotels/${hid}/bookings/${id}/events` }),
    guestDoc: (hid, id) => d(`hotels/${hid}/guests/${id}`),
    roomDoc: (hid, id) => d(`hotels/${hid}/rooms/${id}`),
    roomHistoryCol: (hid, id) => ({ path: `hotels/${hid}/rooms/${id}/history` }),
    roomTypesCol: (hid) => ({ path: `hotels/${hid}/roomTypes` }),
    ledgerCol: (hid) => ({ path: `hotels/${hid}/ledger` }),
    auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
  }
})
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('./bookingRef', () => ({ nextRef: vi.fn(async () => 'FD-0001') }))
vi.mock('firebase/firestore', () => ({
  doc: (col, id) => {
    const docId = id ?? `auto${++h.nextId}`
    return { path: `${col.path}/${docId}`, id: docId }
  },
  serverTimestamp: () => 'SERVER_TS',
  query: (col) => col,
  where: () => null,
  getDocFromCache: vi.fn(async (ref) => ({ exists: () => !!h.docs[ref.path], data: () => h.docs[ref.path] })),
  getDoc: vi.fn(async (ref) => ({ exists: () => !!h.docs[ref.path], data: () => h.docs[ref.path] })),
  getDocsFromCache: vi.fn(async (col) => {
    if (col.path.endsWith('/ledger')) return { docs: h.ledger.map((e) => ({ id: e.id, data: () => e })) }
    const docs = Object.entries(h.docs)
      .filter(([p]) => p.startsWith(`${col.path}/`))
      .map(([p, data]) => ({ id: p.split('/').pop(), data: () => data }))
    return { docs }
  }),
  writeBatch: () => {
    const ops = []
    const batch = {
      ops,
      update: (ref, data) => ops.push({ type: 'update', path: ref.path, data }),
      set: (ref, data, opts) => ops.push({ type: 'set', path: ref.path, data, opts }),
      commit: vi.fn(() => Promise.resolve()),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { walkIn, createReservation, checkIn, extendStay, moveRoom, checkOut, cancelBooking, markNoShow } from './stayActions'

const ctx = {
  hotelId: 'h1', staffId: 'rec', role: 'reception', deviceId: 'dev1',
  settings: { checkoutWithBalance: 'warn', discountPinThresholdKobo: 500000 },
}
const guest = { name: 'Ada Obi', phone: '0803 123 4567', fields: {} }
const opsAt = (b, re) => b.ops.filter((o) => re.test(o.path))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z')) // 11:00 in Lagos, 2026-12-01
  h.batches = []
  h.nextId = 0
  h.tracked = []
  h.ledger = []
  h.docs = {
    'hotels/h1/rooms/101': { status: 'vacant_clean' },
    'hotels/h1/rooms/102': { status: 'inspected' },
    'hotels/h1/rooms/103': { status: 'dirty' },
    'hotels/h1/roomTypes/std': { rateKobo: 2500000 },
  }
})
afterEach(() => vi.useRealTimers())

const walk = (over = {}) =>
  walkIn(ctx, { guest, consent: true, roomId: '101', roomTypeId: 'std', departure: '2026-12-03', rateKobo: 2500000, ...over })

describe('audit entries', () => {
  const auditOf = () => opsAt(h.batches.at(-1), /[/]audit[/]/)
  it('walk-in and reservation each add one booking_created audit op without names or phones', async () => {
    await walk()
    expect(auditOf()).toHaveLength(1)
    expect(auditOf()[0].data).toMatchObject({ action: 'booking_created', entity: 'booking', staffId: 'rec', deviceId: 'dev1', roomId: '101' })
    expect(JSON.stringify(auditOf()[0].data)).not.toMatch(/Ada|0803|234803/)
    await createReservation(ctx, { guest, source: 'phone', roomId: '101', roomTypeId: 'std', arrival: '2026-12-10', departure: '2026-12-12', rateKobo: 2500000 })
    expect(auditOf()).toHaveLength(1)
    expect(auditOf()[0].data.summary).toEqual({ source: 'phone' })
  })
  it('a failed validation writes no batch at all', async () => {
    await expect(walk({ departure: '2026-12-01' })).rejects.toThrow('badDates')
    expect(h.batches).toHaveLength(0)
  })
})

describe('walkIn', () => {
  it('writes guest, head, two events, two night charges and the room in one batch', async () => {
    const res = await walk()
    expect(h.batches).toHaveLength(1)
    const b = h.batches[0]
    const guestOp = opsAt(b, /\/guests\//)[0]
    expect(guestOp.path).toBe('hotels/h1/guests/p2348031234567')
    expect(guestOp.opts).toEqual({ merge: true })
    const head = opsAt(b, /\/bookings\/auto\d+$/)[0]
    expect(head.data).toMatchObject({
      ref: 'FD-0001', status: 'in_house', arrival: '2026-12-01', departure: '2026-12-03',
      rateKobo: 2500000, roomId: '101', deviceId: 'dev1', source: 'walk_in',
    })
    expect(res.id).toBe(head.path.split('/').pop())
    expect(opsAt(b, /\/events\//).map((o) => o.data.type)).toEqual(['created', 'checked_in'])
    const charges = opsAt(b, /\/ledger\//)
    expect(charges.map((o) => o.data.night)).toEqual(['2026-12-01', '2026-12-02'])
    expect(charges.every((o) => o.data.kind === 'charge' && o.data.amountKobo === 2500000)).toBe(true)
    expect(opsAt(b, /\/rooms\/101$/)[0].data.status).toBe('occupied')
    expect(opsAt(b, /\/history\//)[0].data).toMatchObject({ from: 'vacant_clean', to: 'occupied' })
    expect(h.tracked).toHaveLength(1)
  })

  it('uses the Lagos date at 00:30 on a UTC phone', async () => {
    vi.setSystemTime(new Date('2026-12-01T23:30:00Z'))
    await walk({ departure: '2026-12-03' })
    expect(opsAt(h.batches[0], /\/ledger\//).map((o) => o.data.night)).toEqual(['2026-12-02'])
  })

  it('throws roomNotFree on an overlapping active booking and writes nothing', async () => {
    const bookings = [{ id: 'x', status: 'reserved', roomId: '101', arrival: '2026-12-02', departure: '2026-12-04' }]
    await expect(walkIn({ ...ctx, bookings }, {
      guest, consent: true, roomId: '101', departure: '2026-12-03', rateKobo: 2500000,
    })).rejects.toMatchObject({ code: 'roomNotFree' })
    expect(h.batches).toHaveLength(0)
  })

  it('rejects a room that is not ready, no consent, a bad phone, bad dates', async () => {
    await expect(walk({ roomId: '103' })).rejects.toMatchObject({ code: 'roomNotReady' })
    await expect(walk({ consent: false })).rejects.toMatchObject({ code: 'noConsent' })
    await expect(walk({ guest: { ...guest, phone: '123' } })).rejects.toMatchObject({ code: 'badPhone' })
    await expect(walk({ departure: '2026-12-01' })).rejects.toMatchObject({ code: 'badDates' })
    expect(h.batches).toHaveLength(0)
  })

  it('needs a reason when the rate differs from the room type rate', async () => {
    await expect(walk({ rateKobo: 2000000 })).rejects.toMatchObject({ code: 'rateReasonRequired' })
    await walk({ rateKobo: 2000000, rateReason: 'Regular guest' })
    expect(h.batches).toHaveLength(1)
  })

  it('still works when the room cannot be read offline', async () => {
    delete h.docs['hotels/h1/rooms/101']
    await walk()
    expect(h.batches).toHaveLength(1)
  })
})

describe('createReservation and checkIn', () => {
  it('writes a reserved head and one created event, with no charges', async () => {
    await createReservation(ctx, {
      guest, source: 'phone', roomId: '102', roomTypeId: 'std', arrival: '2026-12-05', departure: '2026-12-07', rateKobo: 2500000,
    })
    const b = h.batches[0]
    expect(opsAt(b, /\/bookings\/auto\d+$/)[0].data.status).toBe('reserved')
    expect(opsAt(b, /\/events\//)).toHaveLength(1)
    expect(opsAt(b, /\/ledger\//)).toHaveLength(0)
  })

  it('a phone reservation records no consent: the guest has not seen the notice yet', async () => {
    const input = { guest, source: 'phone', roomId: '102', roomTypeId: 'std', arrival: '2026-12-05', departure: '2026-12-07', rateKobo: 2500000 }
    await createReservation(ctx, input)
    const g = opsAt(h.batches[0], /\/guests\//)[0].data
    expect(g).not.toHaveProperty('consentAt')
    expect(g).not.toHaveProperty('consentVersion')
    // Even a caller passing consent: true cannot stamp it for a guest who was not there.
    h.batches = []
    await createReservation(ctx, { ...input, consent: true })
    expect(opsAt(h.batches[0], /\/guests\//)[0].data).not.toHaveProperty('consentAt')
  })

  const reserved = { id: 'r1', status: 'reserved', roomId: '101', arrival: '2026-12-01', departure: '2026-12-03', rateKobo: 2500000 }

  it('checks a reservation in: status, event, charges, room occupied', async () => {
    await checkIn({ ...ctx, bookings: [reserved] }, 'r1', { consent: true })
    const b = h.batches[0]
    expect(opsAt(b, /\/bookings\/r1$/)[0].data.status).toBe('in_house')
    expect(opsAt(b, /\/ledger\//)).toHaveLength(2)
    expect(opsAt(b, /\/rooms\/101$/)[0].data.status).toBe('occupied')
  })

  it('check-in records the consent on the guest record, with the notice version', async () => {
    await checkIn({ ...ctx, bookings: [{ ...reserved, guestId: 'p2348031234567' }] }, 'r1', { consent: true })
    const g = opsAt(h.batches[0], /\/guests\/p2348031234567$/)[0]
    expect(g.data).toMatchObject({ consentAt: 'SERVER_TS', consentVersion: 1 })
    expect(g.opts).toEqual({ merge: true })
  })

  it('check-in without consent writes nothing', async () => {
    await expect(checkIn({ ...ctx, bookings: [reserved] }, 'r1', { consent: false })).rejects.toMatchObject({ code: 'noConsent' })
    expect(h.batches).toHaveLength(0)
  })

  it('rejects check-in before the arrival date', async () => {
    await expect(checkIn({ ...ctx, bookings: [{ ...reserved, arrival: '2026-12-02' }] }, 'r1', { consent: true }))
      .rejects.toMatchObject({ code: 'notToday' })
    expect(h.batches).toHaveLength(0)
  })
})

describe('extend, move, check out, cancel', () => {
  const inHouse = { id: 'b1', status: 'in_house', roomId: '101', arrival: '2026-12-01', departure: '2026-12-03', rateKobo: 2500000 }

  it('extends from 2 to 4 nights and posts exactly the 2 new charges', async () => {
    await extendStay({ ...ctx, bookings: [inHouse] }, 'b1', '2026-12-05')
    const b = h.batches[0]
    expect(opsAt(b, /\/bookings\/b1$/)[0].data.departure).toBe('2026-12-05')
    expect(opsAt(b, /\/ledger\//).map((o) => o.data.night)).toEqual(['2026-12-03', '2026-12-04'])
  })

  it('refuses to extend into another booking', async () => {
    const next = { id: 'n', status: 'reserved', roomId: '101', arrival: '2026-12-04', departure: '2026-12-06' }
    await expect(extendStay({ ...ctx, bookings: [inHouse, next] }, 'b1', '2026-12-05')).rejects.toMatchObject({ code: 'roomNotFree' })
  })

  it('needs a reason to move, then dirties the old room and occupies the new one', async () => {
    await expect(moveRoom({ ...ctx, bookings: [inHouse] }, 'b1', '102', '  ')).rejects.toMatchObject({ code: 'reasonRequired' })
    await moveRoom({ ...ctx, bookings: [inHouse] }, 'b1', '102', 'AC broken')
    const b = h.batches[0]
    expect(opsAt(b, /\/bookings\/b1$/)[0].data.roomId).toBe('102')
    expect(opsAt(b, /\/rooms\/101$/)[0].data.status).toBe('dirty')
    expect(opsAt(b, /\/rooms\/102$/)[0].data.status).toBe('occupied')
    expect(opsAt(b, /\/events\//)[0].data).toMatchObject({ type: 'moved', reason: 'AC broken', data: { from: '101', to: '102' } })
  })

  it('check-out with a balance: block throws balanceDue, override and warn succeed, room goes dirty', async () => {
    const entries = [{ id: 'c1', kind: 'charge', amountKobo: 5000000, clientAt: 1 }]
    const blocking = { ...ctx, settings: { ...ctx.settings, checkoutWithBalance: 'block' }, bookings: [inHouse] }
    await expect(checkOut(blocking, 'b1', { entries })).rejects.toMatchObject({ code: 'balanceDue' })
    expect(h.batches).toHaveLength(0)
    h.docs['hotels/h1/rooms/101'] = { status: 'occupied' }
    await checkOut(blocking, 'b1', { entries, override: { managerId: 'mgr' } })
    await checkOut({ ...ctx, bookings: [inHouse] }, 'b1', { entries })
    expect(h.batches).toHaveLength(2)
    expect(opsAt(h.batches[1], /\/rooms\/101$/)[0].data.status).toBe('dirty')
    expect(opsAt(h.batches[1], /\/bookings\/b1$/)[0].data.status).toBe('checked_out')
    // The override names who approved, in the audit entry as well as the event.
    expect(opsAt(h.batches[0], /\/audit\//)[0].data.summary).toEqual({ overriddenBy: 'mgr' })
  })

  it('check-out leaves a room alone that staff changed meanwhile (out of order), and still checks out', async () => {
    h.docs['hotels/h1/rooms/101'] = { status: 'out_of_order' }
    await checkOut({ ...ctx, bookings: [inHouse] }, 'b1', { entries: [] })
    expect(opsAt(h.batches[0], /\/bookings\/b1$/)[0].data.status).toBe('checked_out')
    expect(opsAt(h.batches[0], /\/rooms\/101/)).toHaveLength(0)
  })

  it('refuses to extend an in-house stay into a room now out of order', async () => {
    h.docs['hotels/h1/rooms/101'] = { status: 'out_of_order' }
    await expect(extendStay({ ...ctx, bookings: [inHouse] }, 'b1', '2026-12-05')).rejects.toMatchObject({ code: 'roomNotReady' })
    expect(h.batches).toHaveLength(0)
  })

  it('cancels and no-shows only from reserved, with a reason', async () => {
    const res = { id: 'r1', status: 'reserved', roomId: '101', arrival: '2026-12-05', departure: '2026-12-06' }
    await expect(cancelBooking({ ...ctx, bookings: [inHouse] }, 'b1', 'x')).rejects.toMatchObject({ code: 'badTransition' })
    await expect(cancelBooking({ ...ctx, bookings: [res] }, 'r1', '')).rejects.toMatchObject({ code: 'reasonRequired' })
    await cancelBooking({ ...ctx, bookings: [res] }, 'r1', 'Guest called')
    await markNoShow({ ...ctx, bookings: [res] }, 'r1', 'Did not arrive')
    expect(opsAt(h.batches[0], /\/bookings\/r1$/)[0].data.status).toBe('cancelled')
    expect(opsAt(h.batches[1], /\/bookings\/r1$/)[0].data.status).toBe('no_show')
    expect(opsAt(h.batches[0], /\/ledger\//)).toHaveLength(0)
  })
})

describe('createReservation keepGuestName option', () => {
  const input = (over = {}) => ({
    guest: { name: 'Imported Name', phone: '0803 123 4567', fields: {} }, source: 'other', roomId: '101', roomTypeId: 'std',
    arrival: '2026-12-10', departure: '2026-12-12', rateKobo: 2500000, ...over,
  })
  const guestPath = 'hotels/h1/guests/p2348031234567'

  it('keeps the stored name of an existing guest, in the guest record and on the booking', async () => {
    h.docs[guestPath] = { name: 'Real Name', phone: '2348031234567' }
    await createReservation(ctx, input({ keepGuestName: true }))
    const ops = h.batches[0].ops
    expect(ops.find((o) => o.path === guestPath).data.name).toBe('Real Name')
    expect(ops.find((o) => /\/bookings\/[^/]+$/.test(o.path)).data.guestName).toBe('Real Name')
  })
  it('uses the given name for a new guest even with the option', async () => {
    await createReservation(ctx, input({ keepGuestName: true }))
    expect(h.batches[0].ops.find((o) => o.path === guestPath).data.name).toBe('Imported Name')
  })
  it('default behaviour is unchanged: the given name wins', async () => {
    h.docs[guestPath] = { name: 'Real Name', phone: '2348031234567' }
    await createReservation(ctx, input())
    expect(h.batches[0].ops.find((o) => o.path === guestPath).data.name).toBe('Imported Name')
  })
})
