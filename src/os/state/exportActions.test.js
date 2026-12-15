import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({ data: {}, fail: false }))

vi.mock('firebase/firestore', () => ({
  getDoc: async () => ({ exists: () => true, id: 'h1', data: () => ({ name: 'Demo Hotel', settings: { checkoutWithBalance: 'block' } }) }),
  getDocs: async (col) => {
    if (h.fail) throw new Error('offline and uncached')
    return { docs: (h.data[col.name] ?? []).map((d) => ({ id: d.id, data: () => Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'id')) })) }
  },
}))
vi.mock('../firebase/refs', () => ({
  hotelDoc: (id) => ({ name: 'hotel', id }),
  roomsCol: () => ({ name: 'rooms' }),
  bookingsCol: () => ({ name: 'bookings' }),
  guestsCol: () => ({ name: 'guests' }),
  ledgerCol: () => ({ name: 'ledger' }),
  auditCol: () => ({ name: 'audit' }),
}))

import { readAllForExport, readGuests, downloadZip } from './exportActions'

beforeEach(() => {
  h.fail = false
  h.data = {
    rooms: [{ id: 'r1', number: '1' }],
    bookings: [{ id: 'b1', ref: 'FD-0001' }],
    guests: [{ id: 'g1', name: 'Ada' }],
    ledger: [{ id: 'l1', kind: 'payment' }],
    audit: [{ id: 'a1', action: 'checked_in' }],
  }
})

describe('readAllForExport', () => {
  it('merges the hotel, settings and every collection', async () => {
    const out = await readAllForExport('h1')
    expect(out.hotel).toMatchObject({ id: 'h1', name: 'Demo Hotel' })
    expect(out.settings.checkoutWithBalance).toBe('block')
    expect(out.settings.registrationFields.length).toBeGreaterThan(0)
    expect(out.rooms).toEqual([{ id: 'r1', number: '1' }])
    expect(out.bookings[0].ref).toBe('FD-0001')
    expect(out.guests[0].name).toBe('Ada')
    expect(out.ledger).toHaveLength(1)
    expect(out.audit).toHaveLength(1)
  })

  it('rejects when a read fails', async () => {
    h.fail = true
    await expect(readAllForExport('h1')).rejects.toThrow()
  })
})

describe('readGuests', () => {
  it('returns the guest docs', async () => {
    expect(await readGuests('h1')).toEqual([{ id: 'g1', name: 'Ada' }])
  })
})

describe('downloadZip', () => {
  let click
  let downloaded
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { downloaded = this.download })
  })
  afterEach(() => click.mockRestore())

  it('clicks an anchor with the filename and revokes the object URL after a delay (M-15)', () => {
    vi.useFakeTimers()
    try {
      downloadZip([{ name: 'a.txt', content: 'hi' }], 'out.zip')
      expect(click).toHaveBeenCalledTimes(1)
      expect(downloaded).toBe('out.zip')
      expect(URL.createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob)
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1000)
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
    } finally {
      vi.useRealTimers()
    }
    expect(document.querySelector('a[download]')).toBeNull()
  })
})
