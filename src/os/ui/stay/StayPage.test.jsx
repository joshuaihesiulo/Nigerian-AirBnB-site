import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({
  checkOut: vi.fn(),
  recordPayment: vi.fn(),
  saveGuestFields: vi.fn(),
  readDoc: vi.fn(),
  rooms: { rooms: [], loading: false },
  bookings: { bookings: [], loading: false, error: null },
  hotel: { hotel: null, settings: null, loading: false },
  ledger: { entries: [], loading: false, error: null },
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../firebase/refs', () => ({ guestDoc: (hotelId, id) => ({ path: `hotels/${hotelId}/guests/${id}` }) }))
vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../../state/useHotel', () => ({ useHotel: () => h.hotel }))
vi.mock('../../state/useLedger', () => ({ useLedger: () => h.ledger }))
vi.mock('../../state/actionBase', () => ({ readDoc: (...a) => h.readDoc(...a) }))
vi.mock('../../state/guestActions', () => ({ saveGuestFields: (...a) => h.saveGuestFields(...a) }))
vi.mock('../../state/folioActions', () => ({ recordPayment: (...a) => h.recordPayment(...a) }))
vi.mock('../../state/stayActions', () => ({
  checkOut: (...a) => h.checkOut(...a),
  checkIn: vi.fn(),
  extendStay: vi.fn(),
  moveRoom: vi.fn(),
  cancelBooking: vi.fn(),
  markNoShow: vi.fn(),
}))

import { StayPage } from './StayPage'

const booking = (over) => ({
  id: 'b1', ref: 'FD-0001', guestId: 'p2348031234567', guestName: 'Ada Obi', guestPhone: '2348031234567',
  roomId: '101', arrival: '2026-12-01', departure: '2026-12-03', status: 'in_house', rateKobo: 1500000, ...over,
})
const night = { id: 'c1', kind: 'charge', amountKobo: 3000000, label: 'Room night', chargeType: 'room_night', night: '2026-12-01', clientAt: 1 }
const paid = { id: 'p1', kind: 'payment', amountKobo: 3000000, method: 'cash', clientAt: 2 }

function renderPage(path = '/host/os/stay/b1') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/host/os/stay/:bookingId" element={<StayPage />} />
        <Route path="/host/os/today" element={<p>TODAY</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  for (const k of ['checkOut', 'recordPayment', 'saveGuestFields']) h[k].mockReset()
  h.checkOut.mockImplementation(async () => ({ id: 'b1', committed: new Promise(() => {}) }))
  h.recordPayment.mockImplementation(async () => ({ id: 'p9', committed: Promise.resolve() }))
  h.saveGuestFields.mockImplementation(async () => ({ id: 'g', committed: new Promise(() => {}) }))
  h.readDoc.mockReset()
  h.readDoc.mockImplementation(async () => ({ name: 'Ada Obi', fields: { address: '12 Marina' } }))
  h.rooms = { rooms: [{ id: '101', number: '101', status: 'occupied' }, { id: '102', number: '102', status: 'vacant_clean' }], loading: false }
  h.bookings = { bookings: [booking()], loading: false, error: null }
  h.hotel = { hotel: { name: 'Lagos Plaza' }, settings: DEFAULT_SETTINGS, loading: false }
  h.ledger = { entries: [night, paid], loading: false, error: null }
})

describe('StayPage header', () => {
  it('shows the ref, guest, room, dates and a text status', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('FD-0001')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ada Obi')
    expect(screen.getByText('Room 101')).toBeInTheDocument()
    expect(screen.getByText('2026-12-01 to 2026-12-03 (2 nights)')).toBeInTheDocument()
    expect(screen.getByText('In house')).toBeInTheDocument()
  })

  it('says Registration incomplete when a required detail is missing, with a way to complete it', async () => {
    h.hotel = {
      hotel: { name: 'Lagos Plaza' },
      settings: { ...DEFAULT_SETTINGS, registrationFields: [...DEFAULT_SETTINGS.registrationFields.slice(0, 2), { key: 'nextOfKin', label: 'Next of kin', required: true }] },
      loading: false,
    }
    renderPage()
    expect(await screen.findByText('Registration incomplete')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Complete registration' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Next of kin/), { target: { value: 'Mum 0803' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save details' }))
    await waitFor(() => expect(h.saveGuestFields).toHaveBeenCalledTimes(1))
    expect(h.saveGuestFields).toHaveBeenCalledWith(expect.objectContaining({ hotelId: 'h1' }), 'p2348031234567', {
      address: '12 Marina', nextOfKin: 'Mum 0803',
    })
    await waitFor(() => expect(screen.queryByText('Registration incomplete')).toBeNull())
  })

  it('does not say it when every required detail is there', async () => {
    renderPage()
    await waitFor(() => expect(h.readDoc).toHaveBeenCalled())
    expect(screen.queryByText('Registration incomplete')).toBeNull()
  })

  it('looks the guest up in the cache by guest id', async () => {
    renderPage()
    await waitFor(() => expect(h.readDoc).toHaveBeenCalledWith({ path: 'hotels/h1/guests/p2348031234567' }))
  })
})

describe('StayPage states', () => {
  it('shows a loading message while bookings load', () => {
    h.bookings = { bookings: [], loading: true, error: null }
    renderPage()
    expect(screen.getByText('Loading booking...')).toBeInTheDocument()
  })

  it('says so when the booking does not exist', () => {
    h.bookings = { bookings: [], loading: false, error: null }
    renderPage()
    expect(screen.getByText('This booking was not found.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to today' })).toBeInTheDocument()
  })

  it('shows the folio and the in-house actions, without Cancel', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Folio' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check out' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull()
  })

  it('shows Check in and Cancel for a reserved booking', () => {
    h.bookings = { bookings: [booking({ status: 'reserved' })], loading: false, error: null }
    h.ledger = { entries: [], loading: false, error: null }
    renderPage()
    expect(screen.getByRole('button', { name: 'Check in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
    expect(screen.getByText('Reserved')).toBeInTheDocument()
  })

  it('cannot check out while the folio is still loading', () => {
    h.ledger = { entries: [], loading: true, error: null }
    renderPage()
    expect(screen.getByRole('button', { name: 'Check out' })).toBeDisabled()
    expect(screen.getByText('Loading folio...')).toBeInTheDocument()
  })
})

describe('StayPage payment from the board', () => {
  it('opens the payment form when the URL has ?pay=1', () => {
    h.ledger = { entries: [night], loading: false, error: null }
    renderPage('/host/os/stay/b1?pay=1')
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Record payment for FD-0001')
    expect(screen.getByLabelText('Amount (₦)')).toHaveValue('30000')
  })

  it('does not open it without the parameter', () => {
    renderPage()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('StayPage status notices', () => {
  it('says Saved on this phone when a payment is queued, then saved once acknowledged', async () => {
    let ack
    h.recordPayment.mockImplementation(async () => ({ id: 'p9', committed: new Promise((r) => (ack = r)) }))
    h.ledger = { entries: [night], loading: false, error: null }
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Payment recorded. Saved on this phone.')
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => ack())
    expect(screen.getByRole('status')).toHaveTextContent('Payment recorded and saved.')
  })

  it('shows an alert when the write is rejected later', async () => {
    h.recordPayment.mockImplementation(async () => ({ id: 'p9', committed: Promise.reject(new Error('denied')) }))
    h.ledger = { entries: [night], loading: false, error: null }
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Payment recorded could not be saved')
  })
})

describe('StayPage receipt', () => {
  it('shows the receipt after check-out and Back to stay returns to the page', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Check out' }))
    expect(await screen.findByRole('article', { name: 'Receipt FD-0001' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Checked out. Saved on this phone.')
    expect(screen.getByText('Lagos Plaza')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to stay' }))
    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Folio' })).toBeVisible()
  })

  it('has a Receipt button on a checked-out stay', () => {
    h.bookings = { bookings: [booking({ status: 'checked_out' })], loading: false, error: null }
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Receipt' }))
    expect(screen.getByRole('article', { name: 'Receipt FD-0001' })).toBeInTheDocument()
  })

  it('offers no Receipt button on a reserved booking', () => {
    h.bookings = { bookings: [booking({ status: 'reserved' })], loading: false, error: null }
    renderPage()
    expect(screen.queryByRole('button', { name: 'Receipt' })).toBeNull()
  })
})
