import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ next: null, error: null, options: null, unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ roomsCol: (hotelId) => ({ kind: 'roomsCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  onSnapshot: vi.fn((_ref, options, next, error) => {
    h.options = options
    h.next = next
    h.error = error
    return h.unsub
  }),
}))

import { useRooms } from './useRooms'
import { useSyncStatus, resetSyncStore } from './useSyncStatus'

const room = (id, number, extra = {}, pending = false) => ({
  id,
  metadata: { hasPendingWrites: pending },
  data: () => ({ number, floor: 1, typeId: 'std', status: 'vacant_clean', ...extra }),
})
const snap = (docs, { fromCache = false } = {}) => ({
  docs,
  metadata: { fromCache, hasPendingWrites: docs.some((d) => d.metadata.hasPendingWrites) },
})

beforeEach(() => {
  resetSyncStore()
  h.next = null
  h.unsub.mockClear()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('useRooms', () => {
  it('listens with metadata changes and starts loading', () => {
    const { result } = renderHook(() => useRooms('h1'))
    expect(h.options).toEqual({ includeMetadataChanges: true })
    expect(result.current.loading).toBe(true)
    expect(result.current.rooms).toEqual([])
  })

  it('sorts rooms by number naturally: 2, 10, 101', () => {
    const { result } = renderHook(() => useRooms('h1'))
    act(() => h.next(snap([room('a', '101'), room('b', '10'), room('c', '2')])))
    expect(result.current.loading).toBe(false)
    expect(result.current.rooms.map((r) => r.number)).toEqual(['2', '10', '101'])
    expect(result.current.rooms[0]).toMatchObject({ id: 'c', floor: 1, typeId: 'std', status: 'vacant_clean' })
  })

  it('reports fromCache and feeds pending writes into the sync status', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    act(() => h.next(snap([room('a', '1', {}, true), room('b', '2', {}, true)], { fromCache: true })))
    expect(result.current.rooms.fromCache).toBe(true)
    expect(result.current.sync.pendingWrites).toBe(2)
    expect(result.current.sync.label).toBe('2 changes waiting')
  })

  it('stops loading and counts as offline when the listener errors', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    act(() => h.error(new Error('unavailable')))
    expect(result.current.rooms.loading).toBe(false)
    expect(result.current.sync.state).toBe('offline')
  })

  it('unsubscribes on unmount and does not listen without a hotel', () => {
    const { unmount } = renderHook(() => useRooms('h1'))
    unmount()
    expect(h.unsub).toHaveBeenCalledTimes(1)
    h.next = null
    const { result } = renderHook(() => useRooms(null))
    expect(h.next).toBeNull()
    expect(result.current.loading).toBe(false)
  })
})
