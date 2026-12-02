import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({ bookings: { bookings: [], loading: false, error: null }, rooms: { rooms: [], loading: false } }))

vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', role: 'reception' } }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))

import { Search } from './Search'

const b = (over) => ({
  id: 'b1', ref: 'FD-0007', guestName: 'Ada Obi', guestPhone: '0803 123 4567', roomId: 'r101',
  arrival: '2026-12-01', departure: '2026-12-03', status: 'in_house', ...over,
})

function renderSearch() {
  return render(
    <MemoryRouter initialEntries={['/host/os/search']}>
      <Routes>
        <Route path="/host/os/search" element={<Search />} />
        <Route path="/host/os/stay/:id" element={<p>STAY_OPENED</p>} />
      </Routes>
    </MemoryRouter>,
  )
}
const type = (q) => fireEvent.change(screen.getByLabelText('Search bookings'), { target: { value: q } })

beforeEach(() => {
  h.rooms = { rooms: [{ id: 'r101', number: '101' }, { id: 'r202', number: '202' }], loading: false }
  h.bookings = {
    bookings: [b(), b({ id: 'b2', ref: 'FD-0008', guestName: 'José Álvarez', guestPhone: '2347098765432', roomId: 'r202', status: 'reserved' })],
    loading: false,
    error: null,
  }
})

describe('Search', () => {
  it('asks for something to search before typing', () => {
    renderSearch()
    expect(screen.getByText('Type a booking reference, guest name, phone number or room number.')).toBeInTheDocument()
  })

  it('finds a booking by +234 phone when stored as 0803 123 4567, with its status as text', () => {
    renderSearch()
    type('+2348031234567')
    const row = screen.getByRole('link', { name: /FD-0007/ })
    expect(row).toHaveTextContent('Ada Obi')
    expect(row).toHaveTextContent('In house')
    expect(screen.queryByText(/FD-0008/)).toBeNull()
  })

  it('finds by lower-case ref, by accent-free name and by room number', () => {
    renderSearch()
    type('fd-0007')
    expect(screen.getByRole('link', { name: /FD-0007/ })).toBeInTheDocument()
    type('jose')
    expect(screen.getByRole('link', { name: /FD-0008/ })).toHaveTextContent('Reserved')
    type('101')
    expect(screen.getByRole('link', { name: /FD-0007/ })).toHaveTextContent('Room 101')
  })

  it('says when nothing matches', () => {
    renderSearch()
    type('zzzz')
    expect(screen.getByText('No bookings found.')).toBeInTheDocument()
  })

  it('a result opens the stay page', () => {
    renderSearch()
    type('fd-0007')
    fireEvent.click(screen.getByRole('link', { name: /FD-0007/ }))
    expect(screen.getByText('STAY_OPENED')).toBeInTheDocument()
  })
})
