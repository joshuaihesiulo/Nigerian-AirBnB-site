import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], wheres: [], unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: {} }))
vi.mock('../firebase/refs', () => ({ auditCol: (id) => ({ id }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  where: vi.fn((...a) => ({ where: a })),
  query: vi.fn((ref, ...cs) => {
    h.wheres = cs.map((c) => c.where)
    return ref
  }),
  onSnapshot: vi.fn((_r, _o, next) => {
    h.calls.push({ next })
    return h.unsub
  }),
}))

import { useAudit } from './useAudit'
import { resetSyncStore } from './useSyncStatus'

const e = (id, data) => ({ id, metadata: { hasPendingWrites: false }, data: () => data })

beforeEach(() => {
  resetSyncStore()
  h.calls = []
})

describe('useAudit', () => {
  it('queries since a time and returns newest first', () => {
    const { result } = renderHook(() => useAudit('h1', { sinceMs: 100 }))
    expect(h.wheres).toEqual([['clientAt', '>=', 100]])
    act(() => h.calls[0].next({
      docs: [e('a', { clientAt: 1 }), e('b', { clientAt: 2 })],
      metadata: { fromCache: false, hasPendingWrites: false },
    }))
    expect(result.current.entries.map((x) => x.id)).toEqual(['b', 'a'])
    expect(result.current.loading).toBe(false)
  })
  it('does not listen without a hotel', () => {
    renderHook(() => useAudit(null))
    expect(h.calls).toHaveLength(0)
  })
})
