import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ prefix: 'FD', cachedRefs: [], offline: false }))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'u1' } } }))
vi.mock('../firebase/refs', () => ({
  bookingsCol: (hotelId) => ({ kind: 'bookings', hotelId }),
  devicesDoc: (hotelId, uid) => ({ kind: 'device', hotelId, uid }),
}))
vi.mock('firebase/firestore', () => ({
  getDocFromCache: vi.fn(async () => ({ exists: () => true, data: () => ({ prefix: h.prefix }) })),
  getDoc: vi.fn(async () => { throw new Error('network') }),
  getDocsFromCache: vi.fn(async () => ({ docs: h.cachedRefs.map((ref) => ({ id: ref, data: () => ({ ref }) })) })),
  getDocs: vi.fn(async () => { throw new Error('network') }),
}))

import { nextRef } from './bookingRef'

beforeEach(() => {
  localStorage.clear()
  h.prefix = 'FD'
  h.cachedRefs = []
})

describe('practice refs', () => {
  it('uses TR and its own counter without reading the device doc', async () => {
    expect(await nextRef('h1__practice1')).toBe('TR-0001')
    expect(await nextRef('h1__practice1')).toBe('TR-0002')
    expect(localStorage.getItem('os.refCounter.h1__practice1')).toBe('3')
    expect(localStorage.getItem('os.refCounter.h1')).toBeNull()
  })
})

describe('nextRef', () => {
  it('returns FD-0001 then FD-0002', async () => {
    expect(await nextRef('h1')).toBe('FD-0001')
    expect(await nextRef('h1')).toBe('FD-0002')
    expect(localStorage.getItem('os.refCounter.h1')).toBe('3')
  })

  it('recovers from cached refs after localStorage is cleared', async () => {
    h.cachedRefs = ['FD-0007', 'FD-0003', 'OT-0099']
    expect(await nextRef('h1')).toBe('FD-0008')
  })

  it('resolves with the network failing and the cache empty', async () => {
    expect(await nextRef('h1')).toBe('FD-0001')
  })

  it('falls back to XX when no prefix is known', async () => {
    const fs = await import('firebase/firestore')
    fs.getDocFromCache.mockRejectedValueOnce(new Error('miss'))
    expect(await nextRef('h2')).toBe('XX-0001')
  })
})
