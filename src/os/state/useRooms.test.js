import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], options: null, unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ roomsCol: (hotelId) => ({ kind: 'roomsCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  onSnapshot: vi.fn((_ref, options, next, error) => {
    h.options = options
    h.calls.push({ next, error })
    return h.unsub
  }),
}))

import { useRooms } from './useRooms'
import { useSyncStatus, resetSyncStore } from './useSyncStatus'

const last = () => h.calls[h.calls.length - 1]

const room = (id, number, extra = {}, pending = false) => ({
  id,
  metadata: { hasPendingWrites: pending },
  data: () => ({ number, floor: 1, typeId: 'std', status: 'vacant_clean', ...extra }),
})
const snap = (docs, { fromCache = false } = {}) => ({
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

describe('useRooms', () => {
  it('listens with metadata changes and starts loading', () => {
    const { result } = renderHook(() => useRooms('h1'))
    expect(h.options).toEqual({ includeMetadataChanges: true })
    expect(result.current.loading).toBe(true)
    expect(result.current.rooms).toEqual([])
  })

  it('sorts rooms by number naturally: 2, 10, 101', () => {
    const { result } = renderHook(() => useRooms('h1'))
    act(() => last().next(snap([room('a', '101'), room('b', '10'), room('c', '2')])))
    expect(result.current.loading).toBe(false)
    expect(result.current.rooms.map((r) => r.number)).toEqual(['2', '10', '101'])
    expect(result.current.rooms[0]).toMatchObject({ id: 'c', floor: 1, typeId: 'std', status: 'vacant_clean' })
  })

  it('reports fromCache and feeds pending writes into the sync status', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    act(() => last().next(snap([room('a', '1', {}, true), room('b', '2', {}, true)], { fromCache: true })))
    expect(result.current.rooms.fromCache).toBe(true)
    expect(result.current.sync.pendingWrites).toBe(2)
    expect(result.current.sync.label).toBe('2 changes waiting')
  })

  it('is not synced in the gap before its first snapshot', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    expect(result.current.sync.state).toBe('offline')
    act(() => last().next(snap([room('a', '1')])))
    expect(result.current.sync.state).toBe('synced')
  })

  it('stops loading and shows "Saved on this phone" when the listener errors', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    act(() => last().next(snap([room('a', '1')])))
    act(() => last().error(codeError('unavailable')))
    expect(result.current.rooms.loading).toBe(false)
    expect(result.current.sync.state).toBe('offline')
    expect(result.current.sync.label).toBe('Saved on this phone')
  })

  it('shows the no-access label on permission-denied', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    act(() => last().error(codeError('permission-denied')))
    expect(result.current.sync.state).toBe('error')
    expect(result.current.sync.label).toBe('This device cannot reach the hotel data')
  })

  it('resubscribes after an error when the browser comes back online, keeping the rooms', () => {
    const { result } = renderHook(() => ({ rooms: useRooms('h1'), sync: useSyncStatus() }))
    act(() => last().next(snap([room('a', '1')])))
    act(() => last().error(codeError('unavailable')))
    expect(h.calls).toHaveLength(1)
    act(() => window.dispatchEvent(new Event('online')))
    expect(h.calls).toHaveLength(2)
    expect(h.unsub).toHaveBeenCalledTimes(1)
    expect(result.current.rooms.rooms).toHaveLength(1)
    act(() => last().next(snap([room('a', '1'), room('b', '2')])))
    expect(result.current.rooms.rooms).toHaveLength(2)
    expect(result.current.sync.state).toBe('synced')
    // A further online event without an error does not resubscribe.
    act(() => window.dispatchEvent(new Event('online')))
    expect(h.calls).toHaveLength(2)
  })

  it('two instances for the same hotel do not erase each other', () => {
    const { result } = renderHook(() => ({ a: useRooms('h1'), b: useRooms('h1'), sync: useSyncStatus() }))
    const [first, second] = h.calls
    act(() => {
      first.next(snap([room('a', '1')]))
      second.next(snap([room('a', '1', {}, true)]))
    })
    expect(result.current.sync.pendingWrites).toBe(1)
    act(() => first.next(snap([room('a', '1')])))
    expect(result.current.sync.pendingWrites).toBe(1)
    expect(result.current.sync.state).toBe('saving')
  })

  it('unsubscribes on unmount and does not listen without a hotel', () => {
    const { unmount } = renderHook(() => useRooms('h1'))
    unmount()
    expect(h.unsub).toHaveBeenCalledTimes(1)
    h.calls = []
    const { result } = renderHook(() => useRooms(null))
    expect(h.calls).toHaveLength(0)
    expect(result.current.loading).toBe(false)
  })
})
