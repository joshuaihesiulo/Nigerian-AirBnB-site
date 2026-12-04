import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: {} }))
vi.mock('../firebase/refs', () => ({ devicesCol: (id) => ({ id }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  onSnapshot: vi.fn((_r, _o, next) => {
    h.calls.push({ next })
    return h.unsub
  }),
}))

import { useDevices } from './useDevices'
import { resetSyncStore } from './useSyncStatus'

const d = (id, data) => ({ id, metadata: { hasPendingWrites: false }, data: () => data })

beforeEach(() => {
  resetSyncStore()
  h.calls = []
})

describe('useDevices', () => {
  it('maps lastSeenAt to lastSeenMs and keeps labels', () => {
    const { result } = renderHook(() => useDevices('h1'))
    act(() => h.calls[0].next({
      docs: [
        d('u1', { label: 'Front desk', role: 'reception', prefix: 'FD', lastSeenAt: { toMillis: () => 1234 } }),
        d('u2', { role: 'owner' }),
      ],
      metadata: { fromCache: false, hasPendingWrites: false },
    }))
    expect(result.current.labels).toEqual({ u1: 'Front desk', u2: 'u2' })
    expect(result.current.devices).toEqual([
      { id: 'u1', label: 'Front desk', role: 'reception', prefix: 'FD', lastSeenMs: 1234 },
      { id: 'u2', label: 'u2', role: 'owner', prefix: undefined, lastSeenMs: null },
    ])
  })
})
