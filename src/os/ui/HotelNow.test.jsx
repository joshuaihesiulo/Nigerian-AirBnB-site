import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const NOW = Date.parse('2026-12-02T12:00:00Z')
const h = vi.hoisted(() => ({ audit: [], rooms: [], bookings: [], entries: [], devices: [], sync: { state: 'synced', offline: false }, opened: vi.fn() }))

vi.mock('../firebase/client', () => ({ auth: { currentUser: { uid: 'me' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1' }) }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: h.rooms, loading: false }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings, loading: false }) }))
vi.mock('../state/useLedger', () => ({ useLedger: () => ({ entries: h.entries, all: h.entries, loading: false }) }))
vi.mock('../state/useAudit', () => ({ useAudit: () => ({ entries: h.audit, loading: false, error: null }) }))
vi.mock('../state/useClosedShifts', () => ({ useClosedShifts: () => ({ shifts: [], loading: false, error: null }) }))
vi.mock('../state/useDevices', () => ({ useDevices: () => ({ devices: h.devices, labels: {}, loading: false }) }))
vi.mock('../state/useSyncStatus', () => ({ useSyncStatus: () => h.sync }))
vi.mock('../state/metricsActions', () => ({ recordHotelNowOpen: (...a) => h.opened(...a) }))
vi.mock('../state/useNow', () => ({ useNow: () => NOW }))

import { HotelNow } from './HotelNow'

const room = (i, status, extra = {}) => ({ id: 'r' + i, number: String(i), status, ...extra })
const pay = (id, method, amountKobo) => ({ id, kind: 'payment', method, amountKobo, clientAt: NOW - 3600000, deviceId: 'me' })
const view = () => render(<MemoryRouter><HotelNow /></MemoryRouter>)

beforeEach(() => {
  h.rooms = [
    ...[1, 2, 3, 4].map((i) => room(i, 'occupied')),
    room(5, 'out_of_order'), room(6, 'out_of_order'),
    room(7, 'dirty', { updatedAt: NOW - 3 * 3600000 }),
    ...[8, 9, 10].map((i) => room(i, 'vacant_clean')),
  ]
  h.bookings = []
  h.audit = []
  h.entries = [pay('p1', 'cash', 500000), pay('p2', 'transfer', 2000000)]
  h.devices = [{ id: 'desk', label: 'Desk', lastSeenMs: NOW - 14 * 60000 }]
  h.sync = { state: 'synced', offline: false }
  h.opened.mockClear()
})

describe('HotelNow', () => {
  it('records one open on mount', () => {
    view()
    expect(h.opened).toHaveBeenCalledTimes(1)
    expect(h.opened).toHaveBeenCalledWith('h1', 'me')
  })

  it('shows occupancy and rooms by status as text', () => {
    view()
    expect(screen.getByText('4 of 8 rooms (50%)')).toBeInTheDocument()
    expect(screen.getByText(/Dirty: 1/)).toBeInTheDocument()
    expect(screen.getByText('Room 7 dirty for 3 h')).toBeInTheDocument()
  })

  it('shows money today verified versus reported per method', () => {
    view()
    expect(screen.getByText('Cash: ₦5,000 verified, ₦0 reported')).toBeInTheDocument()
    expect(screen.getByText('Transfer: ₦0 verified, ₦20,000 reported')).toBeInTheDocument()
  })

  it('says when the desk was last heard from, without a stale warning at 14 min', () => {
    view()
    expect(screen.getByText('Last heard from the desk: 14 min ago')).toBeInTheDocument()
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument()
  })

  it('warns at 20 minutes', () => {
    h.devices = [{ id: 'desk', label: 'Desk', lastSeenMs: NOW - 20 * 60000 }]
    view()
    expect(screen.getByText(/This may be out of date/)).toBeInTheDocument()
  })

  it('says so when no other device has reported', () => {
    h.devices = [{ id: 'me', label: 'Me', lastSeenMs: NOW - 1000 }]
    view()
    expect(screen.getByText('No other device has reported yet.')).toBeInTheDocument()
  })

  it('warns when this device is offline even if the desk was seen a minute ago', () => {
    h.sync = { state: 'offline', offline: true }
    h.devices = [{ id: 'desk', label: 'Desk', lastSeenMs: NOW - 60000 }]
    view()
    expect(screen.getByText(/This may be out of date/)).toBeInTheDocument()
  })

  it('warns when offline even while a write of this device is still pending (I-1)', () => {
    h.sync = { state: 'saving', pendingWrites: 1, offline: true }
    h.devices = [{ id: 'desk', label: 'Desk', lastSeenMs: NOW - 60000 }]
    view()
    expect(screen.getByText(/This may be out of date/)).toBeInTheDocument()
  })

  it('warns when this device cannot read the hotel (error state)', () => {
    h.sync = { state: 'error', pendingWrites: 0, offline: true }
    h.devices = [{ id: 'desk', label: 'Desk', lastSeenMs: NOW - 60000 }]
    view()
    expect(screen.getByText(/cannot read the hotel right now. This may be out of date/)).toBeInTheDocument()
  })

  it('shows open issues with links', () => {
    h.bookings = ['a', 'b'].map((id) => ({ id, roomId: 'r1', status: 'reserved', arrival: '2026-12-02', departure: '2026-12-04' }))
    view()
    expect(screen.getByRole('link', { name: /1 payment waiting for a check/ })).toHaveAttribute('href', '/payments')
    expect(screen.getByRole('link', { name: /1 double booking/ })).toHaveAttribute('href', '/conflicts')
  })

  it('an empty hotel renders an explanation, no NaN or Infinity', () => {
    h.rooms = []
    h.entries = []
    h.devices = []
    const { container } = view()
    expect(screen.getByText(/No rooms yet/)).toBeInTheDocument()
    expect(screen.getByText('No payments yet today.')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/NaN|Infinity/)
  })

  it('links to the attention list with a count when items exist', () => {
    view()
    // Unverified transfer plus two out-of-order rooms.
    const a = screen.getByRole('link', { name: '3 items need attention' })
    expect(a).toHaveAttribute('href', '/attention')
  })

  it('shows no attention badge when nothing needs attention', () => {
    h.rooms = [room(1, 'vacant_clean')]
    h.entries = []
    view()
    expect(screen.queryByRole('link', { name: /items? needs? attention/ })).toBeNull()
  })
})
