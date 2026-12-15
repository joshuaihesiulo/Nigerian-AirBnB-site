import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const T = Date.parse('2026-12-02T13:05:00+01:00')
const h = vi.hoisted(() => ({ role: 'manager', staffId: 'mgr', entries: [], bookings: [], rooms: [] }))

vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: h.staffId, role: h.role } }) }))
vi.mock('../state/useAudit', () => ({ useAudit: () => ({ entries: h.entries, loading: false, error: null }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings, loading: false }) }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: h.rooms, loading: false }) }))

import { AuditPage } from './AuditPage'

const view = () => render(<MemoryRouter><AuditPage /></MemoryRouter>)

beforeEach(() => {
  h.role = 'manager'
  h.staffId = 'mgr'
  h.bookings = [{ id: 'b12', ref: 'FD-0012' }, { id: 'b13', ref: 'FD-0013' }]
  h.rooms = [{ id: 'r4', number: '4' }, { id: 'r5', number: '5' }]
  h.entries = [
    { id: 'a1', action: 'payment_recorded', bookingId: 'b12', roomId: 'r4', staffId: 'rec', clientAt: T, summary: { amountKobo: 2000000, method: 'transfer' } },
    { id: 'a2', action: 'checked_in', bookingId: 'b13', roomId: 'r5', staffId: 'mgr', clientAt: T - 86400000 },
    { id: 'a3', action: 'room_status', roomId: 'r5', staffId: 'mgr', clientAt: T - 3600000 },
  ]
})

describe('AuditPage', () => {
  it('a manager sees every entry, as plain text rows', () => {
    view()
    expect(screen.getByText('13:05 · Payment recorded · FD-0012 · ₦20,000 transfer')).toBeInTheDocument()
    expect(screen.getByText(/Checked in · FD-0013/)).toBeInTheDocument()
    expect(screen.getByText(/Room status changed · Room 5/)).toBeInTheDocument()
    expect(screen.queryByText('You see your own entries.')).toBeNull()
  })

  it('reception sees only their own entries and is told so', () => {
    h.role = 'reception'
    h.staffId = 'rec'
    view()
    expect(screen.getByText('You see your own entries.')).toBeInTheDocument()
    expect(screen.getByText(/Payment recorded/)).toBeInTheDocument()
    expect(screen.queryByText(/Checked in/)).toBeNull()
  })

  it('filters by booking ref, room number and Lagos date', () => {
    view()
    fireEvent.change(screen.getByLabelText('Booking reference'), { target: { value: 'fd-0012' } })
    expect(screen.getByText(/Payment recorded/)).toBeInTheDocument()
    expect(screen.queryByText(/Checked in/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Booking reference'), { target: { value: '' } })

    fireEvent.change(screen.getByLabelText('Room number'), { target: { value: '5' } })
    expect(screen.queryByText(/Payment recorded/)).toBeNull()
    expect(screen.getByText(/Checked in/)).toBeInTheDocument()
    expect(screen.getByText(/Room status changed/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Room number'), { target: { value: '' } })

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } })
    expect(screen.getByText(/Checked in/)).toBeInTheDocument()
    expect(screen.queryByText(/Payment recorded/)).toBeNull()
  })

  it('an unknown booking reference shows the empty state', () => {
    view()
    fireEvent.change(screen.getByLabelText('Booking reference'), { target: { value: 'FD-9999' } })
    expect(screen.getByText('No audit entries match.')).toBeInTheDocument()
  })

  it('a hotel with no entries shows the empty state', () => {
    h.entries = []
    view()
    expect(screen.getByText('No audit entries match.')).toBeInTheDocument()
  })
})
