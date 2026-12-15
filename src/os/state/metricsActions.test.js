import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'

const h = vi.hoisted(() => ({ setDoc: vi.fn(() => Promise.resolve()), sync: { state: 'synced', offline: false }, tracked: 0, trackOpts: null }))

vi.mock('../firebase/client', () => ({ db: {} }))
vi.mock('../firebase/refs', () => ({
  metricsDoc: (hotel, id) => ({ hotel, id }),
  metricsCol: (hotel) => ({ hotel }),
}))
vi.mock('firebase/firestore', () => ({
  setDoc: (...a) => h.setDoc(...a),
  increment: (n) => ({ inc: n }),
  onSnapshot: vi.fn(),
  query: (c) => c,
  where: () => null,
}))
vi.mock('./useSyncStatus', () => ({
  trackWrite: (p, opts) => (h.tracked++, (h.trackOpts = opts), p),
  useSyncStatus: () => h.sync,
  registerListener: vi.fn(),
  reportSnapshot: vi.fn(),
  reportListenerError: vi.fn(),
  dropListener: vi.fn(),
}))

import { recordCheckInTiming, recordHotelNowOpen, useOfflineMetrics } from './metricsActions'

const NOW = Date.parse('2026-12-02T12:00:00Z')

beforeEach(() => {
  h.setDoc.mockReset()
  h.setDoc.mockImplementation(() => Promise.resolve())
  h.sync = { state: 'synced', offline: false }
  h.tracked = 0
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('recordCheckInTiming', () => {
  it('merges increment(1) and increment(ms) into the day and device doc, tracked', async () => {
    await recordCheckInTiming('h1', 'dev1', 42000)
    expect(h.setDoc).toHaveBeenCalledTimes(1)
    const [ref, data, opts] = h.setDoc.mock.calls[0]
    expect(ref).toEqual({ hotel: 'h1', id: '2026-12-02__dev1' })
    expect(data).toEqual({ day: '2026-12-02', deviceId: 'dev1', checkIns: { inc: 1 }, checkInMsTotal: { inc: 42000 } })
    expect(opts).toEqual({ merge: true })
    expect(Object.keys(data)).not.toContain('staffId')
    expect(h.tracked).toBe(1)
    expect(h.trackOpts).toEqual({ background: true })
  })

  it.each([NaN, 0, -5, 45 * 60000, Infinity, '42000', null])('writes nothing for %s', async (ms) => {
    await recordCheckInTiming('h1', 'dev1', ms)
    expect(h.setDoc).not.toHaveBeenCalled()
  })

  it('writes nothing for a practice hotel', async () => {
    await recordCheckInTiming('h1__practice1', 'dev1', 42000)
    await recordHotelNowOpen('h1__practice1', 'dev1')
    expect(h.setDoc).not.toHaveBeenCalled()
  })

  it('never rejects when the write fails', async () => {
    h.setDoc.mockImplementation(() => Promise.reject(new Error('denied')))
    await expect(recordCheckInTiming('h1', 'dev1', 1000)).resolves.toBeUndefined()
  })
})

describe('recordHotelNowOpen', () => {
  it('increments hotelNowOpens', async () => {
    await recordHotelNowOpen('h1', 'dev1')
    const [ref, data, opts] = h.setDoc.mock.calls[0]
    expect(ref.id).toBe('2026-12-02__dev1')
    expect(data).toEqual({ day: '2026-12-02', deviceId: 'dev1', hotelNowOpens: { inc: 1 } })
    expect(opts).toEqual({ merge: true })
  })
})

describe('useOfflineMetrics', () => {
  it('records one spell and its length after offline then online', () => {
    const hook = renderHook(({ s }) => (h.sync = { state: s, offline: s === 'offline' }, useOfflineMetrics('h1', 'dev1', true)), { initialProps: { s: 'synced' } })
    vi.setSystemTime(Date.now() + 1000)
    hook.rerender({ s: 'offline' })
    vi.setSystemTime(Date.now() + 90000)
    hook.rerender({ s: 'synced' })
    expect(h.setDoc).toHaveBeenCalledTimes(1)
    const [ref, data] = h.setDoc.mock.calls[0]
    expect(ref.id).toBe('2026-12-02__dev1')
    expect(data.offlineSpells).toEqual({ inc: 1 })
    expect(data.offlineMs).toEqual({ inc: 90000 })
    expect(Object.keys(data)).not.toContain('staffId')
  })

  it('keeps counting while a write is pending offline (state saving, offline true)', () => {
    const set = (sync) => (h.sync = sync)
    const hook = renderHook(({ sync }) => (set(sync), useOfflineMetrics('h1', 'dev1', true)), {
      initialProps: { sync: { state: 'synced', offline: false } },
    })
    hook.rerender({ sync: { state: 'offline', offline: true } })
    vi.setSystemTime(Date.now() + 60000)
    hook.rerender({ sync: { state: 'saving', pendingWrites: 1, offline: true } })
    vi.setSystemTime(Date.now() + 240000)
    expect(h.setDoc).not.toHaveBeenCalled()
    hook.rerender({ sync: { state: 'synced', offline: false } })
    expect(h.setDoc).toHaveBeenCalledTimes(1)
    expect(h.setDoc.mock.calls[0][1].offlineMs).toEqual({ inc: 300000 })
  })

  it('ignores a 2 s blip', () => {
    const hook = renderHook(({ s }) => (h.sync = { state: s, offline: s === 'offline' }, useOfflineMetrics('h1', 'dev1', true)), { initialProps: { s: 'synced' } })
    hook.rerender({ s: 'offline' })
    vi.setSystemTime(Date.now() + 2000)
    hook.rerender({ s: 'synced' })
    expect(h.setDoc).not.toHaveBeenCalled()
  })

  it('writes nothing while disabled', () => {
    const hook = renderHook(({ s }) => (h.sync = { state: s, offline: s === 'offline' }, useOfflineMetrics('h1', 'dev1', false)), { initialProps: { s: 'synced' } })
    hook.rerender({ s: 'offline' })
    vi.setSystemTime(Date.now() + 90000)
    hook.rerender({ s: 'synced' })
    expect(h.setDoc).not.toHaveBeenCalled()
  })
})
