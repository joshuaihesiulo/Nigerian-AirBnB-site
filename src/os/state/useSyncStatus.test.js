import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ waits: [] }))

vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => {
    let resolve
    let reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    h.waits.push({ resolve, reject })
    return promise
  }),
}))

import {
  useSyncStatus,
  reportSnapshot,
  registerListener,
  reportListenerError,
  dropListener,
  resetSyncStore,
  resetSyncSession,
  trackWrite,
  startSyncWatch,
} from './useSyncStatus'

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value })
}

const server = { fromCache: false, hasPendingWrites: false, pendingDocs: 0 }
const cached = { fromCache: true, hasPendingWrites: false, pendingDocs: 0 }

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  resetSyncStore()
  h.waits = []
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
      reportSnapshot('rooms', server)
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
    act(() => reportSnapshot('rooms', cached))
    expect(result.current.state).toBe('offline')
    expect(result.current.label).toBe('Saved on this phone')
  })

  it('is offline when a listener only has cached data even if the browser claims online', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', server)
      reportSnapshot('staff', cached)
    })
    expect(result.current.state).toBe('offline')
  })

  it('is synced after a server snapshot, and the age label advances', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-27T10:00:00Z'))
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', server))
    expect(result.current.state).toBe('synced')
    expect(result.current.label).toBe('Synced just now')
    expect(result.current.lastSyncedAt).toBe(Date.parse('2026-11-27T10:00:00Z'))
    act(() => vi.advanceTimersByTime(2 * 60 * 1000))
    expect(result.current.label).toBe('Synced 2 min ago')
  })

  it('goes offline when the browser fires an offline event', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', server))
    expect(result.current.state).toBe('synced')
    act(() => {
      setOnline(false)
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current.state).toBe('offline')
    expect(result.current.label).toBe('Saved on this phone')
  })

  it('keeps lastSyncedAt null when only cached snapshots arrive', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', cached)
      reportSnapshot('rooms', { fromCache: true, hasPendingWrites: true, pendingDocs: 1 })
      reportSnapshot('rooms', cached)
    })
    expect(result.current.lastSyncedAt).toBeNull()
    expect(result.current.state).toBe('offline')
  })
})

describe('dropped listeners', () => {
  it('does not forget pending writes when a listener with pending writes is dropped', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('other', server)
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 2 })
      dropListener('rooms')
    })
    expect(result.current.state).toBe('saving')
    expect(result.current.label).toBe('Saved on this phone')
    expect(result.current.label).not.toMatch(/synced/i)
  })

  it('stays unconfirmed after a drop until Firestore confirms the queue', async () => {
    startSyncWatch({ name: 'db' })
    await act(async () => h.waits[0].resolve())
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('other', server)
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 2 })
      dropListener('rooms')
    })
    expect(result.current.state).toBe('saving')
    expect(h.waits).toHaveLength(2)
    await act(async () => h.waits[1].resolve())
    expect(result.current.state).toBe('synced')
  })

  it('drops a listener without pending writes quietly', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('other', server)
      reportSnapshot('rooms', server)
      dropListener('rooms')
    })
    expect(result.current.state).toBe('synced')
  })
})

describe('trackWrite and startSyncWatch', () => {
  it('counts an in-flight write no listener covers until its promise resolves', async () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', server))
    const d = deferred()
    let returned
    act(() => {
      returned = trackWrite(d.promise)
    })
    expect(returned).toBe(d.promise)
    expect(result.current.state).toBe('saving')
    expect(result.current.label).toBe('1 change waiting')
    await act(async () => d.resolve())
    expect(result.current.state).toBe('synced')
  })

  it('also stops counting a write whose promise rejects', async () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', server))
    const d = deferred()
    act(() => {
      trackWrite(d.promise).catch(() => {})
    })
    expect(result.current.pendingWrites).toBe(1)
    await act(async () => d.reject(new Error('x')))
    expect(result.current.pendingWrites).toBe(0)
  })

  it('uses the larger of listener pending and in-flight writes, not their sum', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 2 })
      trackWrite(new Promise(() => {}))
    })
    expect(result.current.pendingWrites).toBe(2)
    act(() => {
      trackWrite(new Promise(() => {}))
      trackWrite(new Promise(() => {}))
    })
    expect(result.current.pendingWrites).toBe(3)
  })

  it('is unconfirmed (never synced) until waitForPendingWrites resolves', async () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => startSyncWatch({ name: 'db' }))
    act(() => reportSnapshot('rooms', server))
    expect(result.current.state).toBe('saving')
    expect(result.current.label).toBe('Saved on this phone')
    await act(async () => h.waits[0].resolve())
    expect(result.current.state).toBe('synced')
  })

  it('a watch from an old session cannot confirm the new one', async () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => startSyncWatch({ name: 'db' }))
    act(() => {
      resetSyncSession()
      startSyncWatch({ name: 'db' })
      reportSnapshot('rooms', server)
    })
    await act(async () => h.waits[0].resolve())
    expect(result.current.state).toBe('saving')
    await act(async () => h.waits[1].resolve())
    expect(result.current.state).toBe('synced')
  })
})

describe('connectivity independent of pending writes (fix wave I-1, M-7)', () => {
  it('reports offline while a write is pending and the device has no connection', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      registerListener('rooms')
      reportSnapshot('rooms', server)
      setOnline(false)
      trackWrite(new Promise(() => {}))
    })
    expect(result.current.state).toBe('saving')
    expect(result.current.offline).toBe(true)
  })

  it('reports offline when listeners answer from cache even if the browser says online', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      registerListener('rooms')
      reportSnapshot('rooms', { fromCache: true, hasPendingWrites: true, pendingDocs: 1 })
    })
    expect(result.current.state).toBe('saving')
    expect(result.current.offline).toBe(true)
  })

  it('is not offline when online with server snapshots and a pending write', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      registerListener('rooms')
      reportSnapshot('rooms', server)
      trackWrite(new Promise(() => {}))
    })
    expect(result.current.offline).toBe(false)
  })

  it('a background write is not counted as a pending change', () => {
    const { result } = renderHook(() => useSyncStatus())
    let returned
    const p = new Promise(() => {})
    act(() => {
      registerListener('rooms')
      reportSnapshot('rooms', server)
      returned = trackWrite(p, { background: true })
    })
    expect(returned).toBe(p)
    expect(result.current.pendingWrites).toBe(0)
    expect(result.current.state).toBe('synced')
  })
})

describe('registered listeners', () => {
  it('the gap before the first snapshot is not synced', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', server)
      registerListener('types')
    })
    expect(result.current.state).toBe('offline')
    act(() => reportSnapshot('types', server))
    expect(result.current.state).toBe('synced')
  })

  it('is not synced with no registered listener even after a sync time exists', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', server)
      dropListener('rooms')
    })
    expect(result.current.lastSyncedAt).not.toBeNull()
    expect(result.current.state).toBe('offline')
  })

  it('resetSyncSession clears listeners and lastSyncedAt', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => reportSnapshot('rooms', server))
    act(() => resetSyncSession())
    expect(result.current.lastSyncedAt).toBeNull()
    expect(result.current.state).toBe('offline')
  })
})

describe('listener errors', () => {
  it('permission-denied shows the no-access error', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', server)
      reportListenerError('rooms', 'permission-denied')
    })
    expect(result.current.state).toBe('error')
    expect(result.current.label).toBe('This device cannot reach the hotel data')
  })

  it('other errors keep the listener offline', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', server)
      reportListenerError('rooms', 'unavailable')
    })
    expect(result.current.state).toBe('offline')
    expect(result.current.label).toBe('Saved on this phone')
  })

  it('a later server snapshot clears the error', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportListenerError('rooms', 'permission-denied')
      reportSnapshot('rooms', server)
    })
    expect(result.current.state).toBe('synced')
  })
})

describe('review fixes (2026-11-27)', () => {
  it('a session reset forgets writes that may never settle, and ignores their late settle', async () => {
    const { result } = renderHook(() => useSyncStatus())
    const stuck = deferred()
    act(() => {
      trackWrite(stuck.promise)
    })
    expect(result.current.pendingWrites).toBe(1)
    act(() => resetSyncSession())
    expect(result.current.pendingWrites).toBe(0)
    const fresh = deferred()
    act(() => {
      trackWrite(fresh.promise)
    })
    await act(async () => {
      stuck.resolve()
      await stuck.promise
    })
    // The old write settling must not cancel the new session's write.
    expect(result.current.pendingWrites).toBe(1)
  })

  it('shows the waiting count together with the no-access message', () => {
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 2 })
      reportListenerError('staff', 'permission-denied')
    })
    expect(result.current.state).toBe('error')
    expect(result.current.label).toBe('This device cannot reach the hotel data. 2 changes waiting')
  })

  it('retries the pending-writes check after it is rejected', async () => {
    vi.useFakeTimers()
    h.waits = []
    const { result } = renderHook(() => useSyncStatus())
    act(() => startSyncWatch({ name: 'db' }))
    expect(h.waits).toHaveLength(1)
    await act(async () => {
      h.waits[0].reject(new Error('terminated'))
      await Promise.resolve()
    })
    expect(result.current.state).toBe('saving')
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(h.waits).toHaveLength(2)
    await act(async () => {
      h.waits[1].resolve()
      await Promise.resolve()
    })
    act(() => {
      registerListener('rooms')
      reportSnapshot('rooms', server)
    })
    expect(result.current.state).toBe('synced')
  })

  it('a listener dropped with pending writes after sign-out stays unconfirmed until the next session confirms', async () => {
    h.waits = []
    const { result } = renderHook(() => useSyncStatus())
    act(() => {
      resetSyncSession()
      reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 1 })
      dropListener('rooms')
    })
    expect(result.current.state).toBe('saving')
    expect(result.current.label).toBe('Saved on this phone')
    act(() => startSyncWatch({ name: 'db' }))
    await act(async () => {
      h.waits[h.waits.length - 1].resolve()
      await Promise.resolve()
    })
    act(() => {
      registerListener('rooms2')
      reportSnapshot('rooms2', server)
    })
    expect(result.current.state).toBe('synced')
  })
})
