import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSyncStatus, reportSnapshot, dropListener, resetSyncStore } from './useSyncStatus'

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

beforeEach(() => {
  resetSyncStore()
  setOnline(true)
})
afterEach(() => vi.useRealTimers())

describe('useSyncStatus', () => {
  it('says "Saved on this phone" before the server has ever answered', () => {
    const { result } = renderHook(() => useSyncStatus())
    expect(result.current.state).toBe('offline')
    expect(result.current.label).toBe('Saved on this phone')
    expect(result.current.lastSyncedAt).toBeNull()
  })

  it('counts pending writes and never says Synced while any are waiting', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: false, pendingDocs: 0 })
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 3 })
      reportSnapshot('staff', { fromCache: false, hasPendingWrites: true, pendingDocs: 4 })
    })
    expect(result.current.state).toBe('saving')
    expect(result.current.pendingWrites).toBe(7)
    expect(result.current.label).toBe('7 changes waiting')
    expect(result.current.label).not.toMatch(/synced/i)
  })

  it('uses the singular for one change', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', { fromCache: true, hasPendingWrites: true, pendingDocs: 1 }))
    expect(result.current.label).toBe('1 change waiting')
  })

  it('counts a pending snapshot with no flagged docs (a delete) as one change', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 0 }))
    expect(result.current.pendingWrites).toBe(1)
  })

  it('says "Saved on this phone" when offline and reading from cache', () => {
    setOnline(false)
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', { fromCache: true, hasPendingWrites: false, pendingDocs: 0 }))
    expect(result.current.state).toBe('offline')
    expect(result.current.label).toBe('Saved on this phone')
  })

  it('is offline when a listener only has cached data even if the browser claims online', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: false, pendingDocs: 0 })
      reportSnapshot('staff', { fromCache: true, hasPendingWrites: false, pendingDocs: 0 })
    })
    expect(result.current.state).toBe('offline')
  })

  it('is synced after a server snapshot, and the age label advances', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-27T10:00:00Z'))
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', { fromCache: false, hasPendingWrites: false, pendingDocs: 0 }))
    expect(result.current.state).toBe('synced')
    expect(result.current.label).toBe('Synced just now')
    expect(result.current.lastSyncedAt).toBe(Date.parse('2026-11-27T10:00:00Z'))
    act(() => vi.advanceTimersByTime(2 * 60 * 1000))
    expect(result.current.label).toBe('Synced 2 min ago')
  })

  it('goes offline when the browser fires an offline event', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', { fromCache: false, hasPendingWrites: false, pendingDocs: 0 }))
    expect(result.current.state).toBe('synced')
    act(() => {
      setOnline(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current.state).toBe('offline')
    expect(result.current.label).toBe('Saved on this phone')
  })

  it('forgets a listener that was dropped', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 2 })
      dropListener('rooms')
    })
    expect(result.current.pendingWrites).toBe(0)
  })
})
