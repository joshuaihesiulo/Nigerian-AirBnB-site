import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({
  checkIn: vi.fn(),
  extendStay: vi.fn(),
  moveRoom: vi.fn(),
  checkOut: vi.fn(),
  cancelBooking: vi.fn(),
  markNoShow: vi.fn(),
  check: vi.fn(),
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../firebase/refs', () => ({ staffCol: (hotelId) => ({ path: `hotels/${hotelId}/staff` }) }))
vi.mock('firebase/firestore', () => ({
  getDocs: vi.fn(async () => ({
    docs: [{ id: 'mgr', data: () => ({ name: 'Bola', role: 'manager' }) }],
  })),
}))
vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/pinCheck', () => ({ checkStaffPin: (...a) => h.check(...a) }))
vi.mock('../../state/stayActions', () => ({
  checkIn: (...a) => h.checkIn(...a),
  extendStay: (...a) => h.extendStay(...a),
  moveRoom: (...a) => h.moveRoom(...a),
  checkOut: (...a) => h.checkOut(...a),
  cancelBooking: (...a) => h.cancelBooking(...a),
  markNoShow: (...a) => h.markNoShow(...a),
}))

import { StayActionsBar } from './StayActionsBar'

const ctx = { hotelId: 'h1', staffId: 'rec', deviceId: 'dev1' }
const reserved = {
  id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', roomId: '101', arrival: '2026-12-01', departure: '2026-12-03',
  status: 'reserved', rateKobo: 1500000,
}
const inHouse = { ...reserved, status: 'in_house' }
const rooms = [
  { id: '101', number: '101', status: 'occupied' },
  { id: '102', number: '102', status: 'vacant_clean' },
  { id: '103', number: '103', status: 'dirty' },
  { id: '104', number: '104', status: 'inspected' },
  { id: '105', number: '105', status: 'vacant_clean' },
]
const otherStay = { id: 'b2', ref: 'FD-0002', roomId: '105', arrival: '2026-12-02', departure: '2026-12-04', status: 'in_house' }
const owing = [{ id: 'c1', kind: 'charge', amountKobo: 3000000, label: 'Room night', clientAt: 1 }]
const settled = [
  ...owing,
  { id: 'p1', kind: 'payment', amountKobo: 3000000, method: 'cash', clientAt: 2 },
]

const pending = () => ({ id: 'x', committed: new Promise(() => {}) })

function setup(booking, props = {}) {
  const onQueued = vi.fn()
  const onCheckedOut = vi.fn()
  render(
    <StayActionsBar
      ctx={ctx}
      booking={booking}
      entries={settled}
      entriesReady
      settings={DEFAULT_SETTINGS}
      rooms={rooms}
      bookings={[booking, otherStay]}
      roomNumber="101"
      onQueued={onQueued}
      onCheckedOut={onCheckedOut}
      {...props}
    />,
  )
  return { onQueued, onCheckedOut }
}

const btn = (name) => screen.getByRole('button', { name })

beforeEach(() => {
  for (const k of ['checkIn', 'extendStay', 'moveRoom', 'checkOut', 'cancelBooking', 'markNoShow']) {
    h[k].mockReset()
    h[k].mockImplementation(async () => pending())
  }
  h.check.mockReset()
})

describe('StayActionsBar which actions are offered', () => {
  it('a reserved booking offers Check in, Cancel booking and No-show only', () => {
    setup(reserved)
    expect(btn('Check in')).toBeInTheDocument()
    expect(btn('Cancel booking')).toBeInTheDocument()
    expect(btn('No-show')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check out' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Extend stay' })).toBeNull()
  })

  it('an in-house stay offers Extend, Move room and Check out but never Cancel or No-show', () => {
    setup(inHouse)
    expect(btn('Extend stay')).toBeInTheDocument()
    expect(btn('Move room')).toBeInTheDocument()
    expect(btn('Check out')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'No-show' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Check in' })).toBeNull()
  })

  it.each(['checked_out', 'cancelled', 'no_show'])('offers nothing for a %s stay', (status) => {
    setup({ ...reserved, status })
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})

describe('StayActionsBar reserved', () => {
  it('Check in opens the consent confirmation', () => {
    setup(reserved)
    fireEvent.click(btn('Check in'))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Check in Ada Obi, room 101')
  })

  it('Cancel booking needs a reason and then cancels once', async () => {
    const { onQueued } = setup(reserved)
    fireEvent.click(btn('Cancel booking'))
    const dialog = screen.getByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'Confirm cancellation' })
    expect(confirm).toBeDisabled()
    fireEvent.click(confirm)
    expect(h.cancelBooking).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Guest called' } })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(h.cancelBooking).toHaveBeenCalledTimes(1))
    expect(h.cancelBooking).toHaveBeenCalledWith(ctx, 'b1', 'Guest called')
    await waitFor(() => expect(onQueued).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('No-show needs a reason', async () => {
    setup(reserved)
    fireEvent.click(btn('No-show'))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Did not arrive' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm no-show' }))
    await waitFor(() => expect(h.markNoShow).toHaveBeenCalledWith(ctx, 'b1', 'Did not arrive'))
  })
})

describe('StayActionsBar extend and move', () => {
  it('extends to a later date and shows the cost of the added nights', async () => {
    setup(inHouse)
    fireEvent.click(btn('Extend stay'))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New check-out date'), { target: { value: '2026-12-05' } })
    expect(within(dialog).getByText('Adds 2 nights, ₦30,000')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save new date' }))
    await waitFor(() => expect(h.extendStay).toHaveBeenCalledWith(ctx, 'b1', '2026-12-05'))
  })

  it('refuses a date that is not after the current check-out', () => {
    setup(inHouse)
    fireEvent.click(btn('Extend stay'))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New check-out date'), { target: { value: '2026-12-03' } })
    expect(within(dialog).getByText('Choose a date after the current check-out date.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save new date' })).toBeDisabled()
  })

  it('shows the action error when the room is taken', async () => {
    h.extendStay.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'roomNotFree' }))
    setup(inHouse)
    fireEvent.click(btn('Extend stay'))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New check-out date'), { target: { value: '2026-12-05' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save new date' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This room is already booked for those nights.')
  })

  it('Move room lists only other rooms that are free and ready', async () => {
    setup(inHouse)
    fireEvent.click(btn('Move room'))
    const dialog = screen.getByRole('dialog')
    const names = within(dialog).getAllByRole('option').map((o) => o.textContent)
    expect(names).toEqual(['Choose a room', 'Room 102', 'Room 104'])
    expect(within(dialog).getByRole('button', { name: 'Move guest' })).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText('New room'), { target: { value: '102' } })
    expect(within(dialog).getByRole('button', { name: 'Move guest' })).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Noisy AC' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move guest' }))
    await waitFor(() => expect(h.moveRoom).toHaveBeenCalledWith(ctx, 'b1', '102', 'Noisy AC'))
  })
})

describe('StayActionsBar check out', () => {
  it('checks out directly with nothing owing, once even if tapped twice', async () => {
    const { onCheckedOut } = setup(inHouse)
    const button = btn('Check out')
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(h.checkOut).toHaveBeenCalledTimes(1))
    expect(h.checkOut).toHaveBeenCalledWith(ctx, 'b1', { entries: settled })
    await waitFor(() => expect(onCheckedOut).toHaveBeenCalled())
  })

  it('with a balance and warn shows the amount and needs a second confirm', async () => {
    setup(inHouse, { entries: owing })
    fireEvent.click(btn('Check out'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Balance due: ₦30,000')).toBeInTheDocument()
    expect(h.checkOut).not.toHaveBeenCalled()
    const confirm = within(dialog).getByRole('button', { name: 'Check out anyway' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(h.checkOut).toHaveBeenCalledTimes(1))
    expect(h.checkOut).toHaveBeenCalledWith(ctx, 'b1', { entries: owing })
  })

  it('cancelling the warning does not check out', () => {
    setup(inHouse, { entries: owing })
    fireEvent.click(btn('Check out'))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(h.checkOut).not.toHaveBeenCalled()
  })

  describe('when the hotel blocks check-out with a balance', () => {
    const blockSettings = { ...DEFAULT_SETTINGS, checkoutWithBalance: 'block' }

    it('asks for a manager PIN and a wrong PIN does not check out', async () => {
      h.check.mockResolvedValue({ ok: false, reason: 'wrong' })
      setup(inHouse, { entries: owing, settings: blockSettings })
      fireEvent.click(btn('Check out'))
      expect(screen.getByText('Balance due: ₦30,000. A manager must approve this check-out.')).toBeInTheDocument()
      await screen.findByRole('option', { name: /Bola/ })
      fireEvent.change(screen.getByLabelText('Manager PIN'), { target: { value: '0000' } })
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Wrong PIN. Try again.')
      expect(h.checkOut).not.toHaveBeenCalled()
    })

    it('a correct manager PIN checks out with the override', async () => {
      h.check.mockResolvedValue({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
      setup(inHouse, { entries: owing, settings: blockSettings })
      fireEvent.click(btn('Check out'))
      await screen.findByRole('option', { name: /Bola/ })
      fireEvent.change(screen.getByLabelText('Manager PIN'), { target: { value: '1234' } })
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
      await waitFor(() => expect(h.checkOut).toHaveBeenCalledTimes(1))
      expect(h.checkOut).toHaveBeenCalledWith(ctx, 'b1', { override: { managerId: 'mgr' }, entries: owing })
    })

    it('needs no manager when nothing is owing', async () => {
      setup(inHouse, { settings: blockSettings })
      fireEvent.click(btn('Check out'))
      await waitFor(() => expect(h.checkOut).toHaveBeenCalledTimes(1))
      expect(screen.queryByLabelText('Manager PIN')).toBeNull()
    })
  })

  it('cannot check out until the folio has loaded (an empty list is not a zero balance)', () => {
    setup(inHouse, { entries: [], entriesReady: false })
    expect(btn('Check out')).toBeDisabled()
    expect(screen.getByText('Waiting for the folio to load before check-out.')).toBeInTheDocument()
  })

  it('shows the error and allows another try when check-out is refused', async () => {
    h.checkOut.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'balanceDue' }))
    setup(inHouse)
    fireEvent.click(btn('Check out'))
    expect(await screen.findByRole('alert')).toHaveTextContent('A manager must approve check-out while a balance is due.')
    fireEvent.click(btn('Check out'))
    await waitFor(() => expect(h.checkOut).toHaveBeenCalledTimes(2))
  })
})
