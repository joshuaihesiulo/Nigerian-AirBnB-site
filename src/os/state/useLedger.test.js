import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], wheres: [], unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ ledgerCol: (hotelId) => ({ kind: 'ledgerCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  where: vi.fn((...args) => ({ where: args })),
  query: vi.fn((ref, ...cs) => {
    h.wheres = cs.map((c) => c.where)
    return ref
  }),
  onSnapshot: vi.fn((_ref, _options, next, error) => {
    h.calls.push({ next, error })
    return h.unsub
  }),
}))

import { useLedger } from './useLedger'
import { resetSyncStore } from './useSyncStatus'

const last = () => h.calls[h.calls.length - 1]
const entry = (id, data) => ({ id, metadata: { hasPendingWrites: false }, data: () => data })
const snap = (docs) => ({ docs, metadata: { fromCache: false, hasPendingWrites: false } })

beforeEach(() => {
  resetSyncStore()
  h.calls = []
  h.unsub.mockClear()
})

describe('useLedger', () => {
  it('queries one booking folio and sorts by clientAt', () => {
    const { result } = renderHook(() => useLedger('h1', { bookingId: 'b1' }))
    expect(h.wheres).toEqual([['bookingId', '==', 'b1']])
    act(() => last().next(snap([
      entry('2', { kind: 'charge', clientAt: 20, bookingId: 'b1' }),
      entry('1', { kind: 'charge', clientAt: 10, bookingId: 'b1' }),
    ])))
    expect(result.current.entries.map((e) => e.id)).toEqual(['1', '2'])
    expect(result.current.loading).toBe(false)
  })

  it('unverified: queries kinds and 30 days, keeps only reported and disputed payments', () => {
    const before = Date.now()
    const { result } = renderHook(() => useLedger('h1', { unverified: true }))
    expect(h.wheres[0]).toEqual(['kind', 'in', ['payment', 'verification', 'reversal']])
    expect(h.wheres[1][0]).toBe('clientAt')
    expect(h.wheres[1][1]).toBe('>=')
    expect(h.wheres[1][2]).toBeGreaterThanOrEqual(before - 30 * 86400000)
    act(() => last().next(snap([
      entry('p1', { kind: 'payment', method: 'transfer', clientAt: 1 }), // reported
      entry('p2', { kind: 'payment', method: 'transfer', clientAt: 2 }), // verified
      entry('v2', { kind: 'verification', targetId: 'p2', result: 'verified', clientAt: 3 }),
      entry('p3', { kind: 'payment', method: 'transfer', clientAt: 4 }), // reversed
      entry('r3', { kind: 'reversal', targetId: 'p3', clientAt: 5 }),
      entry('p4', { kind: 'payment', method: 'transfer', clientAt: 6 }), // disputed
      entry('v4a', { kind: 'verification', targetId: 'p4', result: 'verified', clientAt: 7 }),
      entry('v4b', { kind: 'verification', targetId: 'p4', result: 'rejected', clientAt: 8 }),
    ])))
    expect(result.current.entries.map((e) => e.id)).toEqual(['p1', 'p4'])
  })

  it('sinceMs: queries only clientAt >= sinceMs and returns every kind sorted', () => {
    const { result } = renderHook(() => useLedger('h1', { sinceMs: 500 }))
    expect(h.wheres).toEqual([['clientAt', '>=', 500]])
    act(() => last().next(snap([
      entry('b', { kind: 'charge', clientAt: 20 }),
      entry('a', { kind: 'payment', method: 'transfer', clientAt: 10 }),
    ])))
    expect(result.current.entries.map((e) => e.id)).toEqual(['a', 'b'])
  })

  it('does not listen without a hotel or a mode', () => {
    renderHook(() => useLedger(null, { unverified: true }))
    renderHook(() => useLedger('h1'))
    expect(h.calls).toHaveLength(0)
  })

  it('is loading, not an empty loaded list, on the render where sinceMs first gets a value', () => {
    const seen = []
    const { rerender } = renderHook(({ since }) => {
      const r = useLedger('h1', { sinceMs: since })
      seen.push({ since, loading: r.loading })
      return r
    }, { initialProps: { since: null } })
    rerender({ since: 1000 })
    const firstWithSince = seen.find((s) => s.since === 1000)
    expect(firstWithSince.loading).toBe(true)
  })
})
