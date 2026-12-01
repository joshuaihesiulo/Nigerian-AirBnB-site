import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const h = vi.hoisted(() => ({ calls: [], unsub: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ hotelDoc: (hotelId) => ({ kind: 'hotelDoc', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  onSnapshot: vi.fn((_ref, _options, next, error) => {
    h.calls.push({ next, error })
    return h.unsub
  }),
}))

import { useHotel, DEFAULT_SETTINGS } from './useHotel'
import { useSyncStatus, resetSyncStore } from './useSyncStatus'

const last = () => h.calls[h.calls.length - 1]
const snap = (data, { fromCache = false } = {}) => ({
  id: 'h1',
  exists: () => data !== null,
  data: () => data,
  metadata: { fromCache, hasPendingWrites: false },
})

beforeEach(() => {
  resetSyncStore()
  h.calls = []
  h.unsub.mockClear()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('useHotel', () => {
  it('gives DEFAULT_SETTINGS when the hotel has no settings', () => {
    const { result } = renderHook(() => useHotel('h1'))
    expect(result.current.loading).toBe(true)
    act(() => last().next(snap({ name: 'Demo' })))
    expect(result.current.loading).toBe(false)
    expect(result.current.hotel.name).toBe('Demo')
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.checkoutWithBalance).toBe('warn')
    expect(DEFAULT_SETTINGS.discountPinThresholdKobo).toBe(500000)
    expect(DEFAULT_SETTINGS.registrationFields.map((f) => f.key)).toEqual([
      'name', 'phone', 'address', 'stateOfOrigin', 'nextOfKin', 'purpose',
    ])
  })

  it('keeps defaults for absent keys and replaces arrays', () => {
    const accounts = [{ id: 'pos-1', label: 'POS', kind: 'pos' }]
    const { result } = renderHook(() => useHotel('h1'))
    act(() => last().next(snap({ settings: { checkoutWithBalance: 'block', paymentAccounts: accounts } })))
    expect(result.current.settings.checkoutWithBalance).toBe('block')
    expect(result.current.settings.paymentAccounts).toEqual(accounts)
    expect(result.current.settings.discountPinThresholdKobo).toBe(500000)
    expect(result.current.settings.registrationFields).toEqual(DEFAULT_SETTINGS.registrationFields)
  })

  it('reports to the sync status and handles a missing hotel doc', () => {
    const { result } = renderHook(() => ({ hotel: useHotel('h1'), sync: useSyncStatus() }))
    expect(result.current.sync.state).toBe('offline')
    act(() => last().next(snap(null)))
    expect(result.current.hotel.hotel).toBe(null)
    expect(result.current.hotel.settings).toEqual(DEFAULT_SETTINGS)
    expect(result.current.sync.state).toBe('synced')
  })

  it('stops loading on a listener error and unsubscribes on unmount', () => {
    const { result, unmount } = renderHook(() => ({ hotel: useHotel('h1'), sync: useSyncStatus() }))
    act(() => last().error(Object.assign(new Error('x'), { code: 'unavailable' })))
    expect(result.current.hotel.loading).toBe(false)
    expect(result.current.sync.state).toBe('offline')
    unmount()
    expect(h.unsub).toHaveBeenCalledTimes(1)
  })
})
