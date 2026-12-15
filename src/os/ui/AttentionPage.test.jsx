import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const H = 3600000
const h = vi.hoisted(() => ({ role: 'manager', rooms: [], bookings: [], entries: [], audit: [], shifts: [], error: null, offline: false }))

vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: 's', role: h.role } }) }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: h.rooms, loading: false }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings, loading: false, error: h.error }) }))
vi.mock('../state/useLedger', () => ({ useLedger: () => ({ entries: h.entries, loading: false }) }))
vi.mock('../state/useAudit', () => ({ useAudit: () => ({ entries: h.audit, loading: false }) }))
vi.mock('../state/useClosedShifts', () => ({ useClosedShifts: () => ({ shifts: h.shifts, loading: false, error: null }) }))
vi.mock('../state/useSyncStatus', () => ({ useSyncStatus: () => ({ offline: h.offline }) }))
vi.mock('../state/useNow', () => ({ useNow: () => NOW }))

import { AttentionPage } from './AttentionPage'

const view = () => render(<MemoryRouter><AttentionPage /></MemoryRouter>)

beforeEach(() => {
  h.role = 'manager'
  h.rooms = []
  h.bookings = []
  h.entries = []
  h.audit = []
  h.shifts = []
  h.error = null
  h.offline = false
})

describe('AttentionPage', () => {
  it('shows an all-clear message when nothing needs attention', () => {
    view()
    expect(screen.getByText('All clear. Nothing needs attention right now.')).toBeInTheDocument()
  })

  it('says alerts are in-app only', () => {
    view()
    expect(screen.getByText(/only inside this app/)).toBeInTheDocument()
  })

  it('groups items and labels severity in text', () => {
    h.rooms = [{ id: 'r7', number: '7', status: 'out_of_order', updatedAt: NOW - H }]
    h.bookings = [{ id: 'b1', ref: 'FD-0001', roomId: 'r2', arrival: '2026-12-10', departure: '2026-12-13', status: 'in_house' }]
    h.entries = [{ id: 'p1', kind: 'payment', method: 'transfer', amountKobo: 2000000, bookingId: 'b1', clientAt: NOW - 30 * H }]
    view()
    expect(screen.getByRole('heading', { name: 'Money' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Reservations and stays' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Maintenance' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Housekeeping' })).toBeNull()
    expect(screen.getAllByText('High priority')).toHaveLength(2)
    expect(screen.getByText('Normal')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Payment of ₦20,000 by Transfer is waiting for a check (30 h old)' })).toHaveAttribute('href', '/payments')
    expect(screen.getByRole('link', { name: /FD-0001 was due to leave on 13 Dec 2026/ })).toHaveAttribute('href', '/stay/b1')
    expect(screen.getByRole('link', { name: 'Room 7 is out of order' })).toHaveAttribute('href', '/board')
  })

  it('lists a short till shift as a high priority money item linking to the shift page', () => {
    h.shifts = [{ id: 's1', status: 'closed', countedCashKobo: 900000, expectedCashKobo: 1000000, closedAt: NOW - H }]
    view()
    expect(screen.getByRole('link', { name: 'A closed till shift was short by ₦1,000' })).toHaveAttribute('href', '/shift')
    expect(screen.getByText('High priority')).toBeInTheDocument()
  })

  it('never says all clear when a listener failed', () => {
    h.error = 'permission-denied'
    view()
    expect(screen.getByRole('alert')).toHaveTextContent(/may be incomplete/)
    expect(screen.queryByText(/All clear/)).toBeNull()
  })

  it('adds a saved-on-this-phone caveat while offline, and says old payments are not shown', () => {
    h.offline = true
    view()
    expect(screen.getByText('Saved on this phone. This may not include the latest changes.')).toBeInTheDocument()
    expect(screen.getByText(/more than 30 days are not shown/)).toBeInTheDocument()
  })

  it('does not show the list to reception', () => {
    h.role = 'reception'
    h.rooms = [{ id: 'r7', number: '7', status: 'out_of_order', updatedAt: NOW }]
    view()
    expect(screen.getByText(/for managers and owners/)).toBeInTheDocument()
    expect(screen.queryByText('Room 7 is out of order')).toBeNull()
  })
})
