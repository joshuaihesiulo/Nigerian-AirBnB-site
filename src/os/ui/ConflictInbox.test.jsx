import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DEFAULT_SETTINGS } from '../domain/settings'

const h = vi.hoisted(() => ({
  moveRoom: vi.fn(),
  rooms: { rooms: [], loading: false },
  bookings: { bookings: [], loading: false, error: null },
  devices: { labels: {}, loading: false },
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../state/useHotel', () => ({ useHotel: () => ({ hotel: null, settings: DEFAULT_SETTINGS, loading: false }) }))
vi.mock('../state/useDevices', () => ({ useDevices: () => h.devices }))
vi.mock('../state/stayActions', () => ({ moveRoom: (...a) => h.moveRoom(...a) }))

import { ConflictInbox } from './ConflictInbox'

const bk = (over) => ({
  id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', roomId: 'r101', arrival: '2026-12-10', departure: '2026-12-12',
  status: 'reserved', deviceId: 'devA', rateKobo: 1500000, ...over,
})

const renderInbox = () => render(<MemoryRouter><ConflictInbox /></MemoryRouter>)

beforeEach(() => {
  h.moveRoom.mockReset()
  h.moveRoom.mockImplementation(async () => ({ id: 'b1', committed: new Promise(() => {}) }))
  h.rooms = {
    rooms: [
      { id: 'r101', number: '101', status: 'vacant_clean' },
      { id: 'r102', number: '102', status: 'vacant_clean' },
    ],
    loading: false,
  }
  h.devices = { labels: { devA: 'Front desk A', devB: 'Night phone' }, loading: false }
  h.bookings = {
    bookings: [bk(), bk({ id: 'b2', ref: 'FD-0002', guestName: 'Bayo Ade', arrival: '2026-12-11', departure: '2026-12-13', deviceId: 'devB' })],
    loading: false,
    error: null,
  }
})

describe('ConflictInbox', () => {
  it('shows one card for two overlapping bookings in room 101, naming both refs, guests, dates and devices', () => {
    renderInbox()
    const cards = screen.getAllByRole('listitem')
    expect(cards).toHaveLength(1)
    const card = cards[0]
    expect(card).toHaveTextContent('Room 101')
    for (const text of ['FD-0001', 'FD-0002', 'Ada Obi', 'Bayo Ade', '2026-12-10', '2026-12-13', 'Front desk A', 'Night phone']) {
      expect(card).toHaveTextContent(text)
    }
  })

  it('says there are no double bookings when the overlap is gone', () => {
    h.bookings = { bookings: [bk()], loading: false, error: null }
    renderInbox()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText('No double bookings.')).toBeInTheDocument()
  })

  it('Move this booking opens the move flow for either booking', () => {
    renderInbox()
    fireEvent.click(screen.getByRole('button', { name: 'Move FD-0002' }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByRole('heading')).toHaveTextContent('FD-0002')
    fireEvent.change(within(sheet).getByLabelText('New room'), { target: { value: 'r102' } })
    fireEvent.change(within(sheet).getByLabelText('Reason'), { target: { value: 'Double booked' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Move guest' }))
    expect(h.moveRoom).toHaveBeenCalledWith(expect.objectContaining({ hotelId: 'h1' }), 'b2', 'r102', 'Double booked')
  })
})
