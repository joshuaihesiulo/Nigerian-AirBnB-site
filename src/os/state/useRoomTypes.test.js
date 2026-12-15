import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], options: null, unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ roomTypesCol: (hotelId) => ({ kind: 'roomTypesCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  onSnapshot: vi.fn((_ref, options, next, error) => {
    h.options = options
    h.calls.push({ next, error })
    return h.unsub
  }),
}))

import { useRoomTypes } from './useRoomTypes'
import { useSyncStatus, resetSyncStore } from './useSyncStatus'

const last = () => h.calls[h.calls.length - 1]

const type = (id, name, pending = false) => ({
  id,
  metadata: { hasPendingWrites: pending },
  data: () => ({ name, rateKobo: 100, capacity: 2 }),
})
const snap = (docs, fromCache = false) => ({
  docs,
  metadata: { fromCache, hasPendingWrites: docs.some((d) => d.metadata.hasPendingWrites) },
})
const codeError = (code) => Object.assign(new Error(code), { code })

beforeEach(() => {
  resetSyncStore()
  h.calls = []
  h.unsub.mockClear()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('useRoomTypes', () => {
  it('lists types sorted by name and reports pending writes to the sync status', () => {
    const { result } = renderHook(() => ({ types: useRoomTypes('h1'), sync: useSyncStatus() }))
    expect(h.options).toEqual({ includeMetadataChanges: true })
    expect(result.current.types.loading).toBe(true)
    act(() => last().next(snap([type('b', 'Suite', true), type('a', 'Deluxe')])))
    expect(result.current.types.types.map((x) => x.name)).toEqual(['Deluxe', 'Suite'])
    expect(result.current.types.types[0]).toEqual({ id: 'a', name: 'Deluxe', rateKobo: 100, capacity: 2 })
    expect(result.current.sync.label).toBe('1 change waiting')
  })

  it('goes offline on listener error and unsubscribes on unmount', () => {
    const { result, unmount } = renderHook(() => ({ types: useRoomTypes('h1'), sync: useSyncStatus() }))
    act(() => last().error(codeError('unavailable')))
    expect(result.current.types.loading).toBe(false)
    expect(result.current.sync.state).toBe('offline')
    unmount()
    expect(h.unsub).toHaveBeenCalledTimes(1)
  })

  it('shows the no-access label on permission-denied', () => {
    const { result } = renderHook(() => ({ types: useRoomTypes('h1'), sync: useSyncStatus() }))
    act(() => last().error(codeError('permission-denied')))
    expect(result.current.sync.state).toBe('error')
    expect(result.current.sync.label).toBe('This device cannot reach the hotel data')
  })

  it('resubscribes after an error when the browser comes back online', () => {
    const { result } = renderHook(() => ({ types: useRoomTypes('h1'), sync: useSyncStatus() }))
    act(() => last().next(snap([type('a', 'Deluxe')])))
    act(() => last().error(codeError('unavailable')))
    act(() => window.dispatchEvent(new Event('online')))
    expect(h.calls).toHaveLength(2)
    expect(result.current.types.types).toHaveLength(1)
    act(() => last().next(snap([type('a', 'Deluxe')])))
    expect(result.current.sync.state).toBe('synced')
  })

  it('two instances for the same hotel do not erase each other', () => {
    const { result } = renderHook(() => ({ a: useRoomTypes('h1'), b: useRoomTypes('h1'), sync: useSyncStatus() }))
    const [first, second] = h.calls
    act(() => {
      first.next(snap([type('a', 'Deluxe')]))
      second.next(snap([type('a', 'Deluxe', true)]))
      first.next(snap([type('a', 'Deluxe')]))
    })
    expect(result.current.sync.pendingWrites).toBe(1)
  })
})
