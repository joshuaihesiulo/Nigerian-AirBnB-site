import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DEFAULT_SETTINGS } from '../domain/settings'

const h = vi.hoisted(() => ({
  calls: [],
  verifyPayment: vi.fn(),
  bookings: { bookings: [], loading: false, error: null },
}))

vi.mock('../firebase/client', () => ({ db: { name: 'db' }, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../firebase/refs', () => ({ ledgerCol: (hotelId) => ({ kind: 'ledgerCol', hotelId }) }))
vi.mock('firebase/firestore', () => ({
  waitForPendingWrites: vi.fn(() => new Promise(() => {})),
  where: vi.fn((...args) => ({ where: args })),
  query: vi.fn((ref) => ref),
  onSnapshot: vi.fn((_ref, _options, next, error) => {
    h.calls.push({ next, error })
    return () => {}
  }),
}))
vi.mock('../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../state/useRooms', () => ({
  useRooms: () => ({ rooms: [{ id: 'r101', number: '101' }, { id: 'r102', number: '102' }], loading: false }),
}))
vi.mock('../state/useHotel', () => ({
  useHotel: () => ({
    hotel: null,
    loading: false,
    settings: { ...DEFAULT_SETTINGS, paymentAccounts: [{ id: 'gt', label: 'GTBank 0123', kind: 'bank' }] },
  }),
}))
vi.mock('../state/folioActions', () => ({ verifyPayment: (...a) => h.verifyPayment(...a) }))

import { UnverifiedQueue } from './UnverifiedQueue'
import { resetSyncStore } from '../state/useSyncStatus'

const entry = (id, data) => ({ id, metadata: { hasPendingWrites: false }, data: () => data })
const snap = (docs) => ({ docs, metadata: { fromCache: false, hasPendingWrites: false } })
const last = () => h.calls[h.calls.length - 1]
const HOUR = 3600000

const pay = (over) => ({
  kind: 'payment', method: 'transfer', amountKobo: 2000000, accountId: 'gt', reference: 'TRF1', bookingId: 'b1',
  clientAt: Date.now() - 2 * HOUR, ...over,
})

beforeEach(() => {
  resetSyncStore()
  h.calls = []
  h.verifyPayment.mockReset()
  h.verifyPayment.mockImplementation(async () => ({ id: 'v', committed: new Promise(() => {}) }))
  h.bookings = {
    bookings: [
      { id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', roomId: 'r101' },
      { id: 'b2', ref: 'FD-0002', guestName: 'Bayo Ade', roomId: 'r102' },
    ],
    loading: false,
    error: null,
  }
})

const renderQueue = () => render(<MemoryRouter><UnverifiedQueue /></MemoryRouter>)

describe('UnverifiedQueue', () => {
  it('lists oldest first with age, amount, method, account, reference and room or ref, and hides verified entries', () => {
    renderQueue()
    act(() => last().next(snap([
      entry('new', pay({ clientAt: Date.now() - 30 * 60000, bookingId: 'b2', reference: 'TRF-NEW' })),
      entry('old', pay({ clientAt: Date.now() - 5 * HOUR, reference: 'TRF-OLD' })),
      entry('done', pay({ clientAt: Date.now() - 3 * HOUR, reference: 'TRF-DONE' })),
      entry('vdone', { kind: 'verification', targetId: 'done', result: 'verified', clientAt: Date.now() - HOUR }),
    ])))
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('TRF-OLD')
    expect(rows[0]).toHaveTextContent('5 h ago')
    expect(rows[0]).toHaveTextContent('₦20,000')
    expect(rows[0]).toHaveTextContent('Bank transfer')
    expect(rows[0]).toHaveTextContent('GTBank 0123')
    expect(rows[0]).toHaveTextContent('FD-0001')
    expect(rows[0]).toHaveTextContent('Room 101')
    expect(rows[0]).toHaveTextContent('Reported')
    expect(rows[1]).toHaveTextContent('TRF-NEW')
    expect(rows[1]).toHaveTextContent('30 min ago')
    expect(screen.queryByText(/TRF-DONE/)).toBeNull()
  })

  it('says nothing is waiting when the queue is empty', () => {
    renderQueue()
    act(() => last().next(snap([])))
    expect(screen.getByText('No payments waiting to be verified.')).toBeInTheDocument()
  })

  it('Mark verified records the check inline', async () => {
    renderQueue()
    act(() => last().next(snap([entry('p1', pay({}))])))
    fireEvent.click(screen.getByRole('button', { name: /Mark verified/ }))
    const sheet = screen.getByRole('dialog')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Confirm verified' }))
    await waitFor(() => expect(h.verifyPayment).toHaveBeenCalledTimes(1))
    expect(h.verifyPayment).toHaveBeenCalledWith(
      expect.objectContaining({ hotelId: 'h1' }), 'p1', 'b1', expect.objectContaining({ result: 'verified', evidence: 'bank_alert' }),
    )
  })

  it('Mark rejected opens the rejection form', () => {
    renderQueue()
    act(() => last().next(snap([entry('p1', pay({}))])))
    fireEvent.click(screen.getByRole('button', { name: /Mark rejected/ }))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm rejected' })).toBeInTheDocument()
  })
})
