import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ next: null, error: null, options: null, unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ roomTypesCol: (hotelId) => ({ kind: 'roomTypesCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  onSnapshot: vi.fn((_ref, options, next, error) => {
    h.options = options
    h.next = next
    h.error = error
    return h.unsub
  }),
}))

import { useRoomTypes } from './useRoomTypes'
import { useSyncStatus, resetSyncStore } from './useSyncStatus'

const type = (id, name, pending = false) => ({
  id,
  metadata: { hasPendingWrites: pending },
  data: () => ({ name, rateKobo: 100, capacity: 2 }),
})
const snap = (docs, fromCache = false) => ({
  docs,
  metadata: { fromCache, hasPendingWrites: docs.some((d) => d.metadata.hasPendingWrites) },
})

beforeEach(() => {
  resetSyncStore()
  h.unsub.mockClear()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('useRoomTypes', () => {
  it('lists types sorted by name and reports pending writes to the sync status', () => {
    const { result } = renderHook(() => ({ types: useRoomTypes('h1'), sync: useSyncStatus() }))
    expect(h.options).toEqual({ includeMetadataChanges: true })
    expect(result.current.types.loading).toBe(true)
    act(() => h.next(snap([type('b', 'Suite', true), type('a', 'Deluxe')])))
    expect(result.current.types.types.map((x) => x.name)).toEqual(['Deluxe', 'Suite'])
    expect(result.current.types.types[0]).toEqual({ id: 'a', name: 'Deluxe', rateKobo: 100, capacity: 2 })
    expect(result.current.sync.label).toBe('1 change waiting')
  })

  it('goes offline on listener error and unsubscribes on unmount', () => {
    const { result, unmount } = renderHook(() => ({ types: useRoomTypes('h1'), sync: useSyncStatus() }))
    act(() => h.error(new Error('x')))
    expect(result.current.types.loading).toBe(false)
    expect(result.current.sync.state).toBe('offline')
    unmount()
    expect(h.unsub).toHaveBeenCalledTimes(1)
  })
})
