import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({ setDoc: vi.fn(() => Promise.resolve()) }))

vi.mock('../firebase/client', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {} }))
vi.mock('../firebase/refs', () => ({ devicesDoc: (hotel, uid) => ({ hotel, uid }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  serverTimestamp: () => 'TS',
  setDoc: h.setDoc,
}))

import { useHeartbeat } from './useHeartbeat'
import { resetSyncStore, computeSyncStatus } from './useSyncStatus'

beforeEach(() => {
  resetSyncStore()
  h.setDoc.mockClear()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

describe('useHeartbeat', () => {
  it('writes nothing while disabled', () => {
    renderHook(() => useHeartbeat('h1', false))
    vi.advanceTimersByTime(300000)
    expect(h.setDoc).not.toHaveBeenCalled()
  })
  it('writes lastSeenAt at once, then every 120 s', () => {
    renderHook(() => useHeartbeat('h1', true))
    expect(h.setDoc).toHaveBeenCalledTimes(1)
    expect(h.setDoc.mock.calls[0][0]).toEqual({ hotel: 'h1', uid: 'u1' })
    expect(h.setDoc.mock.calls[0][1]).toEqual({ lastSeenAt: 'TS' })
    vi.advanceTimersByTime(120000)
    expect(h.setDoc).toHaveBeenCalledTimes(2)
  })
  it('a heartbeat is not shown as a pending change of the user (M-7)', () => {
    h.setDoc.mockImplementationOnce(() => new Promise(() => {}))
    renderHook(() => useHeartbeat('h1', true))
    expect(computeSyncStatus().pendingWrites).toBe(0)
  })
  it('stops the timer on unmount', () => {
    const { unmount } = renderHook(() => useHeartbeat('h1', true))
    unmount()
    vi.advanceTimersByTime(300000)
    expect(h.setDoc).toHaveBeenCalledTimes(1)
  })
})
