import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], options: null, wheres: [], unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ bookingsCol: (hotelId) => ({ kind: 'bookingsCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  where: vi.fn((...args) => ({ where: args })),
  query: vi.fn((ref, ...cs) => {
    h.wheres = cs.map((c) => c.where)
    return ref
  }),
  onSnapshot: vi.fn((_ref, options, next, error) => {
    h.options = options
    h.calls.push({ next, error })
    return h.unsub
  }),
}))

import { useBookings } from './useBookings'
import { useSyncStatus, resetSyncStore } from './useSyncStatus'
import { addDays, lagosToday } from '../domain/dates'

const last = () => h.calls[h.calls.length - 1]
const bk = (id, arrival, pending = false) => ({
  id,
  metadata: { hasPendingWrites: pending },
  data: () => ({ arrival, departure: '2099-01-01' }),
})
const snap = (docs, fromCache = false) => ({
  docs,
  metadata: { fromCache, hasPendingWrites: docs.some((d) => d.metadata.hasPendingWrites) },
})

beforeEach(() => {
  resetSyncStore()
  h.calls = []
  h.unsub.mockClear()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('useBookings', () => {
  it('queries departure from 90 days ago and starts loading', () => {
    const { result } = renderHook(() => useBookings('h1'))
    expect(h.options).toEqual({ includeMetadataChanges: true })
    expect(h.wheres).toEqual([['departure', '>=', addDays(lagosToday(), -90)]])
    expect(result.current.loading).toBe(true)
  })

  it('sorts by arrival and reports to the sync store', () => {
    const { result } = renderHook(() => ({ b: useBookings('h1'), sync: useSyncStatus() }))
    act(() => last().next(snap([bk('b', '2030-02-02', true), bk('a', '2030-01-01'), bk('c', '2030-03-03')], true)))
    expect(result.current.b.bookings.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(result.current.b.loading).toBe(false)
    expect(result.current.sync.pendingWrites).toBe(1)
  })

  it('surfaces listener errors and unsubscribes on unmount', () => {
    const { result, unmount } = renderHook(() => useBookings('h1'))
    act(() => last().error(Object.assign(new Error('x'), { code: 'unavailable' })))
    expect(result.current.error).toBe('unavailable')
    expect(result.current.loading).toBe(false)
    unmount()
    expect(h.unsub).toHaveBeenCalledTimes(1)
  })

  it('does not listen without a hotel', () => {
    const { result } = renderHook(() => useBookings(null))
    expect(h.calls).toHaveLength(0)
    expect(result.current.loading).toBe(false)
  })
})
