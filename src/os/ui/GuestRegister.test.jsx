import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const h = vi.hoisted(() => ({ role: 'manager', bookings: [], guests: [] }))

vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: 's', role: h.role } }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings, loading: false }) }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: [{ id: 'r1', number: '12' }], loading: false }) }))
vi.mock('../state/useHotel', () => ({
  useHotel: () => ({
    settings: { registrationFields: [{ key: 'name', label: 'Full name' }, { key: 'phone', label: 'Phone number' }, { key: 'nextOfKin', label: 'Next of kin' }] },
  }),
}))
vi.mock('../state/exportActions', () => ({ readGuests: async () => h.guests }))

import { GuestRegister } from './GuestRegister'

const setRange = (from, to) => {
  fireEvent.change(screen.getByLabelText('From'), { target: { value: from } })
  fireEvent.change(screen.getByLabelText('To'), { target: { value: to } })
}

beforeEach(() => {
  h.role = 'manager'
  h.bookings = [
    { id: 'b1', ref: 'FD-0001', guestId: 'g1', guestName: 'Ada Obi', roomId: 'r1', arrival: '2026-12-01', departure: '2026-12-03', status: 'in_house' },
    { id: 'b2', ref: 'FD-0002', guestId: 'g2', guestName: 'Outside Guest', roomId: 'r1', arrival: '2026-11-01', departure: '2026-11-02', status: 'checked_out' },
  ]
  h.guests = [
    { id: 'g1', name: 'Ada Obi', phone: '+2348012345678', fields: { nextOfKin: 'Chike' } },
    { id: 'g2', name: 'Outside Guest', phone: '+2348000000000', fields: {} },
  ]
})

describe('GuestRegister', () => {
  it('columns follow the registration fields and the range excludes outside guests', async () => {
    render(<GuestRegister />)
    setRange('2026-12-01', '2026-12-02')
    expect(await screen.findByText('Chike')).toBeInTheDocument()
    expect(screen.getByText('Ada Obi')).toBeInTheDocument()
    expect(screen.getByText('+2348012345678')).toBeInTheDocument()
    expect(screen.queryByText('Outside Guest')).toBeNull()
    const heads = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(heads).toEqual(['Booking', 'Arrival', 'Departure', 'Room', 'Full name', 'Phone number', 'Next of kin'])
  })

  it('Print calls window.print', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(<GuestRegister />)
    fireEvent.click(screen.getByRole('button', { name: 'Print' }))
    expect(print).toHaveBeenCalledTimes(1)
    print.mockRestore()
  })

  it('an empty range says so', async () => {
    render(<GuestRegister />)
    setRange('2025-01-01', '2025-01-02')
    expect(await screen.findByText('No guests in this range.')).toBeInTheDocument()
  })

  it('is for managers only', () => {
    h.role = 'reception'
    render(<GuestRegister />)
    expect(screen.getByText('Only a manager or owner can open this page.')).toBeInTheDocument()
  })
})
