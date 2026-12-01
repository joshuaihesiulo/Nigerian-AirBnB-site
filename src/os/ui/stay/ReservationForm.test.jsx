import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({
  createReservation: vi.fn(),
  rooms: { rooms: [], loading: false },
  types: { types: [], loading: false },
  bookings: { bookings: [], loading: false, error: null },
  hotel: { hotel: null, settings: null, loading: false },
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../../state/useRoomTypes', () => ({ useRoomTypes: () => h.types }))
vi.mock('../../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../../state/useHotel', () => ({ useHotel: () => h.hotel }))
vi.mock('../../state/stayActions', () => ({ createReservation: (...a) => h.createReservation(...a) }))

import { ReservationForm } from './ReservationForm'

const standard = { id: 'standard', name: 'Standard', rateKobo: 1500000, capacity: 2 }
const deluxe = { id: 'deluxe', name: 'Deluxe', rateKobo: 2500000, capacity: 3 }
const room = (id, typeId) => ({ id, number: id, typeId, status: 'vacant_clean' })
const booking = (over) => ({
  id: 'b1', ref: 'FD-0001', roomId: '101', arrival: '2026-12-02', departure: '2026-12-04', status: 'reserved', ...over,
})

function renderForm() {
  return render(
    <MemoryRouter initialEntries={['/host/os/reserve']}>
      <Routes>
        <Route path="/host/os/reserve" element={<ReservationForm />} />
      </Routes>
    </MemoryRouter>,
  )
}

const setField = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const saveButton = () => screen.getByRole('button', { name: 'Save booking' })

function setDates(arrival, departure) {
  setField('Arrival date', arrival)
  setField('Departure date', departure)
}

function fillValid() {
  setDates('2026-12-10', '2026-12-12')
  setField('Room type', 'standard')
  fireEvent.click(screen.getByRole('radio', { name: 'Room 101' }))
  setField('Phone number', '0803 123 4567')
  setField('Full name', 'Ada Obi')
}

beforeEach(() => {
  h.createReservation.mockReset()
  h.createReservation.mockImplementation(async () => ({ id: 'new1', committed: new Promise(() => {}) }))
  h.rooms = { rooms: [room('101', 'standard'), room('102', 'standard'), room('201', 'deluxe')], loading: false }
  h.types = { types: [standard, deluxe], loading: false }
  h.bookings = { bookings: [], loading: false, error: null }
  h.hotel = { hotel: null, settings: DEFAULT_SETTINGS, loading: false }
})

describe('ReservationForm free rooms', () => {
  it('lists only rooms of the chosen type that are free for the dates', () => {
    h.bookings = { bookings: [booking()], loading: false, error: null }
    renderForm()
    setDates('2026-12-03', '2026-12-05')
    setField('Room type', 'standard')
    expect(screen.queryByRole('radio', { name: 'Room 101' })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Room 102' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Room 201' })).toBeNull()
  })

  it('offers room 101 again when the stay starts the day it is vacated', () => {
    h.bookings = { bookings: [booking()], loading: false, error: null }
    renderForm()
    setDates('2026-12-03', '2026-12-05')
    setField('Room type', 'standard')
    expect(screen.queryByRole('radio', { name: 'Room 101' })).toBeNull()
    setDates('2026-12-04', '2026-12-06')
    expect(screen.getByRole('radio', { name: 'Room 101' })).toBeInTheDocument()
  })

  it('ignores cancelled bookings', () => {
    h.bookings = { bookings: [booking({ status: 'cancelled' })], loading: false, error: null }
    renderForm()
    setDates('2026-12-03', '2026-12-05')
    setField('Room type', 'standard')
    expect(screen.getByRole('radio', { name: 'Room 101' })).toBeInTheDocument()
  })

  it('says when no room of that type is free', () => {
    h.bookings = {
      bookings: [booking(), booking({ id: 'b2', roomId: '102' })], loading: false, error: null,
    }
    renderForm()
    setDates('2026-12-03', '2026-12-05')
    setField('Room type', 'standard')
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByText('No free room of this type for those dates.')).toBeInTheDocument()
  })

  it('clears the chosen room when it stops being free after a date change', () => {
    h.bookings = { bookings: [booking({ arrival: '2026-12-10', departure: '2026-12-11' })], loading: false, error: null }
    renderForm()
    setDates('2026-12-04', '2026-12-06')
    setField('Room type', 'standard')
    fireEvent.click(screen.getByRole('radio', { name: 'Room 101' }))
    expect(screen.getByRole('radio', { name: 'Room 101' })).toBeChecked()
    setDates('2026-12-10', '2026-12-12')
    expect(screen.queryByRole('radio', { name: 'Room 101' })).toBeNull()
    setDates('2026-12-04', '2026-12-06')
    expect(screen.getByRole('radio', { name: 'Room 101' })).not.toBeChecked()
  })
})

describe('ReservationForm validation', () => {
  it('shows an error when departure is on or before arrival, and offers no rooms', () => {
    renderForm()
    setField('Room type', 'standard')
    setDates('2026-12-05', '2026-12-05')
    expect(screen.getByRole('alert')).toHaveTextContent('The departure date must be after the arrival date.')
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    setDates('2026-12-05', '2026-12-04')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    setDates('2026-12-05', '2026-12-06')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('requires a specific room, and says so beside the disabled button', () => {
    renderForm()
    setDates('2026-12-10', '2026-12-12')
    setField('Room type', 'standard')
    setField('Phone number', '0803 123 4567')
    setField('Full name', 'Ada Obi')
    expect(saveButton()).toBeDisabled()
    expect(screen.getByText('Choose a room to continue.')).toBeInTheDocument()
    expect(saveButton()).toHaveAccessibleDescription('Choose a room to continue.')
    fireEvent.click(screen.getByRole('radio', { name: 'Room 101' }))
    expect(saveButton()).toBeEnabled()
  })

  it('says why when the room type, phone or name is missing', () => {
    renderForm()
    expect(screen.getByText('Choose a room type to continue.')).toBeInTheDocument()
    setField('Room type', 'standard')
    fireEvent.click(screen.getByRole('radio', { name: 'Room 101' }))
    expect(screen.getByText('Enter a valid phone number to continue.')).toBeInTheDocument()
    setField('Phone number', '0803 123 4567')
    expect(screen.getByText('Enter the guest name to continue.')).toBeInTheDocument()
  })

  it('prefills the rate from the room type and needs a reason to change it', () => {
    renderForm()
    fillValid()
    expect(screen.getByLabelText('Rate per night (₦)')).toHaveValue('15000')
    expect(screen.getByTestId('reserve-total')).toHaveTextContent('₦30,000')
    expect(screen.queryByLabelText('Reason for a different rate')).toBeNull()
    setField('Rate per night (₦)', '12000')
    expect(screen.getByLabelText('Reason for a different rate')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    setField('Reason for a different rate', ' Regular guest ')
    expect(saveButton()).toBeEnabled()
    expect(screen.getByTestId('reserve-total')).toHaveTextContent('₦24,000')
  })

  it('every field has a label and the controls are at least 44px tall', () => {
    renderForm()
    fillValid()
    const form = screen.getByRole('form', { name: 'New booking' })
    for (const control of within(form).getAllByRole('textbox')) expect(control).toHaveAccessibleName()
    for (const control of within(form).getAllByRole('combobox')) expect(control).toHaveAccessibleName()
    for (const control of within(form).getAllByRole('radio')) expect(control).toHaveAccessibleName()
    expect(saveButton().className).toContain('min-h-[44px]')
    expect(screen.getByLabelText('Room type').className).toContain('min-h-[44px]')
    expect(screen.getByLabelText('Booking source').className).toContain('min-h-[44px]')
  })
})

describe('ReservationForm submit', () => {
  it('calls createReservation once with the source and the right input', async () => {
    renderForm()
    setField('Booking source', 'whatsapp')
    fillValid()
    setField('Notes (optional)', ' Late arrival ')
    fireEvent.click(saveButton())
    await waitFor(() => expect(h.createReservation).toHaveBeenCalledTimes(1))
    const [ctx, input] = h.createReservation.mock.calls[0]
    expect(ctx).toMatchObject({ hotelId: 'h1', staffId: 'rec', deviceId: 'dev1', role: 'reception' })
    expect(input).toEqual({
      source: 'whatsapp',
      roomId: '101',
      roomTypeId: 'standard',
      arrival: '2026-12-10',
      departure: '2026-12-12',
      rateKobo: 1500000,
      rateReason: null,
      notes: 'Late arrival',
      guest: { name: 'Ada Obi', phone: '0803 123 4567', fields: {} },
    })
  })

  it('sends the reason when the rate was changed', async () => {
    renderForm()
    fillValid()
    setField('Rate per night (₦)', '12,000.50')
    setField('Reason for a different rate', ' Regular guest ')
    fireEvent.click(saveButton())
    await waitFor(() => expect(h.createReservation).toHaveBeenCalled())
    expect(h.createReservation.mock.calls[0][1]).toMatchObject({ rateKobo: 1200050, rateReason: 'Regular guest' })
  })

  it('defaults the source to phone and has all four sources', async () => {
    renderForm()
    const source = screen.getByLabelText('Booking source')
    expect(source).toHaveValue('phone')
    expect(within(source).getAllByRole('option').map((o) => o.value)).toEqual(['walk_in', 'phone', 'whatsapp', 'other'])
    fillValid()
    fireEvent.click(saveButton())
    await waitFor(() => expect(h.createReservation).toHaveBeenCalled())
    expect(h.createReservation.mock.calls[0][1].source).toBe('phone')
  })

  it('tapping Save several times queues one booking', async () => {
    let release
    h.createReservation.mockImplementation(
      () => new Promise((resolve) => { release = () => resolve({ id: 'new1', committed: new Promise(() => {}) }) }),
    )
    renderForm()
    fillValid()
    const btn = saveButton()
    fireEvent.click(btn)
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(h.createReservation).toHaveBeenCalledTimes(1)
    release()
    await screen.findByRole('status')
    expect(h.createReservation).toHaveBeenCalledTimes(1)
  })

  it('shows "Saved on this phone" as soon as it is queued, then "saved" only when committed resolves', async () => {
    let commit
    const committed = new Promise((resolve) => { commit = resolve })
    h.createReservation.mockImplementation(async () => ({ id: 'new1', committed }))
    renderForm()
    fillValid()
    fireEvent.click(saveButton())
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Booking queued. Saved on this phone.')
    expect(status).not.toHaveTextContent('and saved')
    expect(screen.getByRole('link', { name: 'Open booking' })).toHaveAttribute('href', '/host/os/stay/new1')
    commit()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Booking saved.'))
  })

  it('an unsaved booking is reported as an alert, not as saved', async () => {
    let fail
    const committed = new Promise((_, reject) => { fail = reject })
    h.createReservation.mockImplementation(async () => ({ id: 'new1', committed }))
    renderForm()
    fillValid()
    fireEvent.click(saveButton())
    await screen.findByRole('status')
    fail(new Error('permission-denied'))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
  })

  it('"New booking" after saving starts a fresh form', async () => {
    renderForm()
    fillValid()
    fireEvent.click(saveButton())
    await screen.findByRole('status')
    fireEvent.click(screen.getByRole('button', { name: 'Make another booking' }))
    expect(screen.getByLabelText('Full name')).toHaveValue('')
    expect(saveButton()).toBeDisabled()
  })

  it('shows a rule error, keeps the form and allows a retry', async () => {
    h.createReservation.mockImplementationOnce(async () => {
      throw Object.assign(new Error('roomNotFree'), { code: 'roomNotFree' })
    })
    renderForm()
    fillValid()
    fireEvent.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('This room is already booked for those nights.')
    expect(screen.getByLabelText('Full name')).toHaveValue('Ada Obi')
    expect(saveButton()).toBeEnabled()
    fireEvent.click(saveButton())
    await screen.findByRole('status')
    expect(h.createReservation).toHaveBeenCalledTimes(2)
  })
})
