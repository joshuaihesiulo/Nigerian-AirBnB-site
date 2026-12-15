import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { addDays, lagosToday } from '../../domain/dates'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({
  checkIn: vi.fn(),
  rooms: { rooms: [], loading: false },
  bookings: { bookings: [], loading: false, error: null },
  hotel: { hotel: null, settings: null, loading: false },
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../../state/useHotel', () => ({ useHotel: () => h.hotel }))
vi.mock('../../state/stayActions', () => ({ checkIn: (...a) => h.checkIn(...a) }))

import { TodayLists } from './TodayLists'

const today = lagosToday()
const tomorrow = addDays(today, 1)
const yesterday = addDays(today, -1)

const booking = (over) => ({
  id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', guestPhone: '2348031234567', roomId: '101',
  arrival: today, departure: tomorrow, status: 'reserved', rateKobo: 1500000, ...over,
})

function renderLists() {
  return render(
    <MemoryRouter initialEntries={['/host/os/today']}>
      <Routes>
        <Route path="/host/os/today" element={<TodayLists />} />
      </Routes>
    </MemoryRouter>,
  )
}

const section = (name) => screen.getByRole('region', { name })

beforeEach(() => {
  h.checkIn.mockReset()
  h.checkIn.mockImplementation(async () => ({ id: 'b1', committed: new Promise(() => {}) }))
  h.rooms = { rooms: [{ id: '101', number: '101' }, { id: 'r2', number: '202' }], loading: false }
  h.bookings = { bookings: [], loading: false, error: null }
  h.hotel = { hotel: null, settings: DEFAULT_SETTINGS, loading: false }
})

describe('TodayLists sections', () => {
  it('puts a reserved booking arriving today under Arrivals with count 1', () => {
    h.bookings = { bookings: [booking()], loading: false, error: null }
    renderLists()
    expect(screen.getByRole('heading', { name: 'Arrivals (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'In house (0)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Departures (0)' })).toBeInTheDocument()
    expect(within(section('Arrivals (1)')).getByText('FD-0001')).toBeInTheDocument()
  })

  it('puts an in-house booking departing today under both In house and Departures', () => {
    h.bookings = {
      bookings: [booking({ status: 'in_house', arrival: yesterday, departure: today })], loading: false, error: null,
    }
    renderLists()
    expect(screen.getByRole('heading', { name: 'Arrivals (0)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'In house (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Departures (1)' })).toBeInTheDocument()
    expect(within(section('In house (1)')).getByText('FD-0001')).toBeInTheDocument()
    expect(within(section('Departures (1)')).getByText('FD-0001')).toBeInTheDocument()
  })

  it('an in-house booking leaving later is not a departure; other days and closed stays are left out', () => {
    h.bookings = {
      bookings: [
        booking({ id: 'a', ref: 'FD-0010', status: 'in_house', arrival: yesterday, departure: addDays(today, 2) }),
        booking({ id: 'b', ref: 'FD-0011', arrival: tomorrow, departure: addDays(today, 2) }),
        booking({ id: 'c', ref: 'FD-0012', status: 'checked_out', arrival: yesterday, departure: today }),
        booking({ id: 'd', ref: 'FD-0013', status: 'cancelled' }),
      ],
      loading: false,
      error: null,
    }
    renderLists()
    expect(screen.getByRole('heading', { name: 'Arrivals (0)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'In house (1)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Departures (0)' })).toBeInTheDocument()
    expect(screen.queryByText('FD-0011')).toBeNull()
    expect(screen.queryByText('FD-0012')).toBeNull()
    expect(screen.queryByText('FD-0013')).toBeNull()
  })

  it('says each section is empty', () => {
    renderLists()
    expect(screen.getByText('No arrivals today.')).toBeInTheDocument()
    expect(screen.getByText('Nobody is in house.')).toBeInTheDocument()
    expect(screen.getByText('No departures today.')).toBeInTheDocument()
  })

  it('shows a loading line while bookings load', () => {
    h.bookings = { bookings: [], loading: true, error: null }
    renderLists()
    expect(screen.getByText('Loading bookings...')).toBeInTheDocument()
  })
})

describe('TodayLists rows', () => {
  beforeEach(() => {
    h.bookings = {
      bookings: [booking({ departure: addDays(today, 3) })], loading: false, error: null,
    }
  })

  it('shows ref, guest name, room number and nights', () => {
    renderLists()
    const row = within(section('Arrivals (1)')).getByRole('listitem')
    expect(row).toHaveTextContent('FD-0001')
    expect(row).toHaveTextContent('Ada Obi')
    expect(row).toHaveTextContent('Room 101')
    expect(row).toHaveTextContent('3 nights')
  })

  it('uses the room number, not the room id, and singular for one night', () => {
    h.bookings = { bookings: [booking({ roomId: 'r2' })], loading: false, error: null }
    renderLists()
    const row = within(section('Arrivals (1)')).getByRole('listitem')
    expect(row).toHaveTextContent('Room 202')
    expect(row).toHaveTextContent('1 night')
    expect(row).not.toHaveTextContent('1 nights')
  })

  it('opens the stay page for the booking', () => {
    renderLists()
    expect(screen.getByRole('link', { name: /FD-0001/ })).toHaveAttribute('href', '/host/os/stay/b1')
  })

  it('has a call link and a WhatsApp link with text labels and 44px targets', () => {
    renderLists()
    const call = screen.getByRole('link', { name: 'Call Ada Obi' })
    const wa = screen.getByRole('link', { name: 'WhatsApp Ada Obi' })
    expect(call).toHaveAttribute('href', 'tel:+2348031234567')
    expect(wa).toHaveAttribute('href', 'https://wa.me/2348031234567')
    expect(call).toHaveTextContent('Call')
    expect(wa).toHaveTextContent('WhatsApp')
    expect(call.className).toContain('min-h-[44px]')
    expect(wa.className).toContain('min-h-[44px]')
  })

  it('leaves out the contact links when the booking has no phone', () => {
    h.bookings = { bookings: [booking({ guestPhone: null })], loading: false, error: null }
    renderLists()
    expect(screen.queryByRole('link', { name: /Call/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull()
  })

  it('only Arrivals rows have a Check in button', () => {
    h.bookings = {
      bookings: [
        booking({ id: 'a', ref: 'FD-0001' }),
        booking({ id: 'i', ref: 'FD-0002', status: 'in_house', arrival: yesterday, departure: today }),
      ],
      loading: false,
      error: null,
    }
    renderLists()
    expect(within(section('Arrivals (1)')).getByRole('button', { name: 'Check in FD-0001' })).toBeInTheDocument()
    expect(within(section('In house (1)')).queryByRole('button', { name: /Check in/ })).toBeNull()
    expect(within(section('Departures (1)')).queryByRole('button', { name: /Check in/ })).toBeNull()
  })
})

describe('TodayLists check-in confirmation', () => {
  beforeEach(() => {
    h.bookings = { bookings: [booking()], loading: false, error: null }
  })

  const openSheet = () => fireEvent.click(screen.getByRole('button', { name: 'Check in FD-0001' }))
  const confirmButton = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' })

  it('Check in does not call checkIn: it opens a sheet with the consent notice', () => {
    renderLists()
    openSheet()
    expect(h.checkIn).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAccessibleName('Check in Ada Obi, room 101')
    expect(within(dialog).getByRole('checkbox', { name: 'Guest agrees' })).not.toBeChecked()
  })

  it('keeps Check in disabled with a visible reason until consent is ticked', () => {
    renderLists()
    openSheet()
    expect(confirmButton()).toBeDisabled()
    expect(within(screen.getByRole('dialog')).getByText('Tick "Guest agrees" to continue.')).toBeInTheDocument()
    expect(confirmButton()).toHaveAccessibleDescription('Tick "Guest agrees" to continue.')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
    expect(confirmButton()).toBeEnabled()
    expect(h.checkIn).not.toHaveBeenCalled()
  })

  it('calls checkIn once with consent: true, even on repeated taps, and closes on queue', async () => {
    let release
    h.checkIn.mockImplementation(
      () => new Promise((resolve) => { release = () => resolve({ id: 'b1', committed: new Promise(() => {}) }) }),
    )
    renderLists()
    openSheet()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
    const btn = confirmButton()
    fireEvent.click(btn)
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(h.checkIn).toHaveBeenCalledTimes(1)
    const [ctx, id, opts] = h.checkIn.mock.calls[0]
    expect(ctx).toMatchObject({ hotelId: 'h1', staffId: 'rec', deviceId: 'dev1', role: 'reception' })
    expect(id).toBe('b1')
    expect(opts).toEqual({ consent: true })
    release()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(h.checkIn).toHaveBeenCalledTimes(1)
  })

  it('says "Saved on this phone" at once and "saved" only when committed resolves', async () => {
    let commit
    const committed = new Promise((resolve) => { commit = resolve })
    h.checkIn.mockImplementation(async () => ({ id: 'b1', committed }))
    renderLists()
    openSheet()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
    fireEvent.click(confirmButton())
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Ada Obi checked in. Saved on this phone.')
    commit()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Ada Obi checked in and saved.'))
  })

  it('shows a rule error in the sheet, keeps it open and allows a retry', async () => {
    h.checkIn.mockImplementationOnce(async () => {
      throw Object.assign(new Error('roomNotReady'), { code: 'roomNotReady' })
    })
    renderLists()
    openSheet()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
    fireEvent.click(confirmButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('This room is not clean and ready to sell.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(confirmButton()).toBeEnabled()
    fireEvent.click(confirmButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(h.checkIn).toHaveBeenCalledTimes(2)
  })

  it('Cancel closes the sheet without calling checkIn', () => {
    renderLists()
    openSheet()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(h.checkIn).not.toHaveBeenCalled()
  })

  it('the sheet controls are at least 44px tall', () => {
    renderLists()
    openSheet()
    expect(confirmButton().className).toContain('min-h-[44px]')
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }).className).toContain('min-h-[44px]')
    expect(screen.getByRole('button', { name: 'Check in FD-0001' }).className).toContain('min-h-[44px]')
  })
})
