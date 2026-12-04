import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { addDays, lagosToday } from '../../domain/dates'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({
  walkIn: vi.fn(),
  timing: vi.fn(() => Promise.resolve()),
  readDoc: vi.fn(async () => null),
  types: { types: [{ id: 'standard', name: 'Standard', rateKobo: 1500000, capacity: 2 }], loading: false },
  bookings: { bookings: [], loading: false, error: null },
  hotel: { hotel: null, settings: null, loading: false },
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../firebase/refs', () => ({ guestDoc: (hotelId, id) => ({ path: `hotels/${hotelId}/guests/${id}` }) }))
vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/useRoomTypes', () => ({ useRoomTypes: () => h.types }))
vi.mock('../../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../../state/useHotel', () => ({ useHotel: () => h.hotel }))
vi.mock('../../state/actionBase', () => ({ readDoc: (...a) => h.readDoc(...a) }))
vi.mock('../../state/metricsActions', () => ({ recordCheckInTiming: (...a) => h.timing(...a) }))
vi.mock('../../state/stayActions', () => ({ walkIn: (...a) => h.walkIn(...a) }))

import { WalkInSheet } from './WalkInSheet'

const room = { id: '101', number: '101', typeId: 'standard', status: 'vacant_clean' }

function renderSheet(props = {}) {
  const onClose = vi.fn()
  const onCheckedIn = vi.fn()
  const returnFocus = vi.fn()
  render(<WalkInSheet room={room} onClose={onClose} onCheckedIn={onCheckedIn} returnFocus={returnFocus} {...props} />)
  return { onClose, onCheckedIn, returnFocus }
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const checkInButton = () => screen.getByRole('button', { name: 'Check in' })

function fillValid() {
  type('Phone number', '0803 123 4567')
  type('Full name', 'Ada Obi')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
}

beforeEach(() => {
  h.walkIn.mockReset()
  h.timing.mockClear()
  h.walkIn.mockImplementation(async () => ({ id: 'b1', committed: new Promise(() => {}) }))
  h.readDoc.mockReset()
  h.readDoc.mockImplementation(async () => null)
  h.types = { types: [{ id: 'standard', name: 'Standard', rateKobo: 1500000, capacity: 2 }], loading: false }
  h.bookings = { bookings: [], loading: false, error: null }
  h.hotel = { hotel: null, settings: DEFAULT_SETTINGS, loading: false }
})

describe('WalkInSheet', () => {
  it('opens for the room with the room type rate prefilled and a total', () => {
    renderSheet()
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Check in room 101')
    expect(screen.getByLabelText('Rate per night (₦)')).toHaveValue('15000')
    expect(screen.getByLabelText('Nights')).toHaveValue(1)
    expect(screen.getByTestId('walkin-total')).toHaveTextContent('₦15,000')
  })

  it('total is nights times rate in naira', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'More nights' }))
    fireEvent.click(screen.getByRole('button', { name: 'More nights' }))
    expect(screen.getByLabelText('Nights')).toHaveValue(3)
    expect(screen.getByTestId('walkin-total')).toHaveTextContent('₦45,000')
    fireEvent.click(screen.getByRole('button', { name: 'Fewer nights' }))
    expect(screen.getByTestId('walkin-total')).toHaveTextContent('₦30,000')
  })

  it('never goes below one night', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Fewer nights' }))
    expect(screen.getByLabelText('Nights')).toHaveValue(1)
  })

  it('autofills the name and details for a cached guest and says Returning guest', async () => {
    h.readDoc.mockImplementation(async () => ({
      name: 'Ada Obi', phone: '2348031234567', fields: { address: '12 Marina' },
    }))
    renderSheet()
    type('Phone number', '0803 123 4567')
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Ada Obi'))
    expect(screen.getByText('Returning guest')).toBeInTheDocument()
    expect(h.readDoc).toHaveBeenCalledWith({ path: 'hotels/h1/guests/p2348031234567' })
  })

  it('does not look the guest up until the phone number is valid', () => {
    renderSheet()
    type('Phone number', '0803 12')
    expect(h.readDoc).not.toHaveBeenCalled()
    expect(screen.queryByText('Returning guest')).toBeNull()
  })

  it('a guest lookup that finds nothing does not block anything', async () => {
    renderSheet()
    type('Phone number', '0803 123 4567')
    await waitFor(() => expect(h.readDoc).toHaveBeenCalled())
    expect(screen.queryByText('Returning guest')).toBeNull()
    expect(screen.getByLabelText('Full name')).toHaveValue('')
  })

  it('keeps the button disabled without consent and shows the reason', () => {
    renderSheet()
    type('Phone number', '0803 123 4567')
    type('Full name', 'Ada Obi')
    expect(checkInButton()).toBeDisabled()
    expect(screen.getByText('Tick "Guest agrees" to continue.')).toBeInTheDocument()
    expect(checkInButton()).toHaveAccessibleDescription('Tick "Guest agrees" to continue.')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
    expect(checkInButton()).toBeEnabled()
  })

  it('says why when the phone number or name is missing', () => {
    renderSheet()
    expect(screen.getByText('Enter a valid phone number to continue.')).toBeInTheDocument()
    type('Phone number', '0803 123 4567')
    expect(screen.getByText('Enter the guest name to continue.')).toBeInTheDocument()
  })

  it('shows an error when the rate is changed without a reason, and the button stays disabled', () => {
    renderSheet()
    fillValid()
    expect(screen.queryByLabelText('Reason for a different rate')).toBeNull()
    type('Rate per night (₦)', '12000')
    expect(screen.getByLabelText('Reason for a different rate')).toBeInTheDocument()
    expect(screen.getAllByText('Enter a reason for changing the rate.').length).toBeGreaterThan(0)
    expect(checkInButton()).toBeDisabled()
    type('Reason for a different rate', 'Regular guest')
    expect(checkInButton()).toBeEnabled()
    expect(screen.getByTestId('walkin-total')).toHaveTextContent('₦12,000')
  })

  it('only required registration fields block submit', () => {
    h.hotel = {
      ...h.hotel,
      settings: {
        ...DEFAULT_SETTINGS,
        registrationFields: DEFAULT_SETTINGS.registrationFields.map((f) =>
          f.key === 'address' ? { ...f, required: true } : f,
        ),
      },
    }
    renderSheet()
    fillValid()
    expect(checkInButton()).toBeDisabled()
    expect(screen.getByText('Fill in the required details: Address')).toBeInTheDocument()
    type(/^Address/, '12 Marina')
    expect(checkInButton()).toBeEnabled()
  })

  it('optional registration fields never block submit', () => {
    renderSheet()
    fillValid()
    expect(checkInButton()).toBeEnabled()
  })

  it('calls walkIn with the right input', async () => {
    const { onCheckedIn } = renderSheet()
    fillValid()
    fireEvent.click(screen.getByRole('button', { name: 'More nights' }))
    fireEvent.click(checkInButton())
    await waitFor(() => expect(onCheckedIn).toHaveBeenCalled())
    expect(h.walkIn).toHaveBeenCalledTimes(1)
    const [ctx, input] = h.walkIn.mock.calls[0]
    expect(ctx).toMatchObject({ hotelId: 'h1', staffId: 'rec', deviceId: 'dev1', role: 'reception' })
    expect(input).toEqual({
      roomId: '101',
      roomTypeId: 'standard',
      departure: addDays(lagosToday(), 2),
      rateKobo: 1500000,
      rateReason: null,
      guest: { name: 'Ada Obi', phone: '0803 123 4567', fields: {} },
      consent: true,
    })
  })

  it('sends the rate reason when the rate was changed', async () => {
    const { onCheckedIn } = renderSheet()
    fillValid()
    type('Rate per night (₦)', '12,000.50')
    type('Reason for a different rate', ' Regular guest ')
    fireEvent.click(checkInButton())
    await waitFor(() => expect(onCheckedIn).toHaveBeenCalled())
    expect(h.walkIn.mock.calls[0][1]).toMatchObject({ rateKobo: 1200050, rateReason: 'Regular guest' })
  })

  it('double-clicking Check in calls walkIn once', async () => {
    let release
    h.walkIn.mockImplementation(
      () => new Promise((resolve) => { release = () => resolve({ id: 'b1', committed: new Promise(() => {}) }) }),
    )
    const { onCheckedIn } = renderSheet()
    fillValid()
    const btn = checkInButton()
    fireEvent.click(btn)
    fireEvent.click(btn)
    fireEvent.click(btn)
    expect(h.walkIn).toHaveBeenCalledTimes(1)
    release()
    await waitFor(() => expect(onCheckedIn).toHaveBeenCalledTimes(1))
    expect(h.walkIn).toHaveBeenCalledTimes(1)
  })

  it('closes while committed is still pending, and hands committed to the caller', async () => {
    const committed = new Promise(() => {})
    h.walkIn.mockImplementation(async () => ({ id: 'b1', committed }))
    const { onCheckedIn } = renderSheet()
    fillValid()
    fireEvent.click(checkInButton())
    await waitFor(() => expect(onCheckedIn).toHaveBeenCalledWith({ id: 'b1', committed }))
  })

  it('records the check-in time once when the batch is queued', async () => {
    const { onCheckedIn } = renderSheet()
    fillValid()
    fireEvent.click(checkInButton())
    await waitFor(() => expect(onCheckedIn).toHaveBeenCalledTimes(1))
    expect(h.timing).toHaveBeenCalledTimes(1)
    const [hotelId, deviceId, ms] = h.timing.mock.calls[0]
    expect([hotelId, deviceId]).toEqual(['h1', 'dev1'])
    expect(Number.isFinite(ms) && ms >= 0).toBe(true)
  })

  it('records nothing when walkIn fails validation', async () => {
    h.walkIn.mockImplementationOnce(async () => {
      throw Object.assign(new Error('roomNotFree'), { code: 'roomNotFree' })
    })
    renderSheet()
    fillValid()
    fireEvent.click(checkInButton())
    await screen.findByRole('alert')
    expect(h.timing).not.toHaveBeenCalled()
  })

  it('shows a rule error from walkIn, keeps the sheet open and allows a retry', async () => {
    h.walkIn.mockImplementationOnce(async () => {
      throw Object.assign(new Error('roomNotFree'), { code: 'roomNotFree' })
    })
    const { onCheckedIn } = renderSheet()
    fillValid()
    fireEvent.click(checkInButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('This room is already booked for those nights.')
    expect(onCheckedIn).not.toHaveBeenCalled()
    expect(checkInButton()).toBeEnabled()
    fireEvent.click(checkInButton())
    await waitFor(() => expect(onCheckedIn).toHaveBeenCalledTimes(1))
    expect(h.walkIn).toHaveBeenCalledTimes(2)
  })

  it('every field has a label and the buttons are at least 44px tall', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Fill in now' }))
    const dialog = screen.getByRole('dialog')
    for (const control of within(dialog).getAllByRole('textbox')) expect(control).toHaveAccessibleName()
    for (const control of within(dialog).getAllByRole('spinbutton')) expect(control).toHaveAccessibleName()
    for (const control of within(dialog).getAllByRole('checkbox')) expect(control).toHaveAccessibleName()
    expect(checkInButton().className).toContain('min-h-[44px]')
    expect(screen.getByRole('button', { name: 'More nights' }).className).toContain('min-h-[44px]')
    expect(screen.getByRole('button', { name: 'Fewer nights' }).className).toContain('min-h-[44px]')
    expect(screen.getByRole('button', { name: 'Cancel' }).className).toContain('min-h-[44px]')
  })

  it('Cancel closes the sheet without calling walkIn', () => {
    const { onClose } = renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(h.walkIn).not.toHaveBeenCalled()
  })
})
