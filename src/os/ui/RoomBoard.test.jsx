import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { lagosToday, addDays } from '../domain/dates'
import { ROOM_STATUSES, statusLabel } from '../domain/roomStatus'
import { DEFAULT_SETTINGS } from '../domain/settings'

const h = vi.hoisted(() => ({
  session: null,
  rooms: { rooms: [], loading: false, fromCache: false },
  setRoomStatus: vi.fn(async () => {}),
  walkIn: vi.fn(),
  bookings: { bookings: [], loading: false, error: null },
  ledger: { entries: [], loading: false, error: null },
  settings: null,
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../firebase/refs', () => ({ guestDoc: (hotelId, id) => ({ path: `hotels/${hotelId}/guests/${id}` }) }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../state/useRoomTypes', () => ({
  useRoomTypes: () => ({ types: [{ id: 'standard', name: 'Standard', rateKobo: 1500000, capacity: 2 }], loading: false }),
}))
vi.mock('../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../state/useLedger', () => ({ useLedger: () => h.ledger }))
vi.mock('../state/useHotel', () => ({ useHotel: () => ({ hotel: null, settings: h.settings ?? DEFAULT_SETTINGS, loading: false }) }))
vi.mock('../state/actionBase', () => ({ readDoc: async () => null }))
vi.mock('../state/stayActions', () => ({ walkIn: (...a) => h.walkIn(...a) }))
vi.mock('../state/roomActions', async () => {
  const actual = await vi.importActual('../state/roomActions')
  return { ...actual, setRoomStatus: (...a) => h.setRoomStatus(...a) }
})

import { RoomBoard } from './RoomBoard'

const seeded = () =>
  Array.from({ length: 12 }, (_, i) => {
    const floor = i < 6 ? 1 : 2
    const number = String(floor * 100 + (i % 6) + 1)
    return { id: number, number, floor, typeId: 'standard', status: ROOM_STATUSES[i % ROOM_STATUSES.length] }
  })

const renderBoard = () =>
  render(
    <MemoryRouter>
      <RoomBoard />
    </MemoryRouter>,
  )

beforeEach(() => {
  h.setRoomStatus.mockClear()
  h.session = { hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }
  h.rooms = { rooms: seeded(), loading: false, fromCache: false }
  h.bookings = { bookings: [], loading: false, error: null }
  h.ledger = { entries: [], loading: false, error: null }
  h.settings = null
})

describe('RoomBoard', () => {
  it('renders 12 seeded rooms, each with a visible text label', () => {
    renderBoard()
    const tiles = screen.getAllByRole('button', { name: /^Room / })
    expect(tiles).toHaveLength(12)
    tiles.forEach((tile, i) => {
      const room = h.rooms.rooms[i]
      expect(within(tile).getByText(room.number)).toBeVisible()
      expect(within(tile).getByText(statusLabel(room.status))).toBeVisible()
    })
  })

  it('shows loading text while rooms load', () => {
    h.rooms = { rooms: [], loading: true, fromCache: true }
    renderBoard()
    expect(screen.getByText('Loading rooms...')).toBeInTheDocument()
  })

  it('a receptionist sees Being cleaned but not Out of order for a dirty room', () => {
    h.rooms.rooms[0].status = 'dirty'
    renderBoard()
    fireEvent.click(screen.getAllByRole('button', { name: /^Room / })[0])
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).queryByRole('button', { name: 'Out of order' })).toBeNull()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Being cleaned' }))
    expect(h.setRoomStatus).toHaveBeenCalledWith('h1', '101', 'cleaning', 'rec', { from: 'dirty', role: 'reception' })
  })

  it('a receptionist has no status changes for a vacant clean room', () => {
    h.rooms.rooms[0].status = 'vacant_clean'
    renderBoard()
    fireEvent.click(screen.getAllByRole('button', { name: /^Room / })[0])
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).queryByRole('button', { name: 'Out of order' })).toBeNull()
    expect(within(sheet).getByText('No status changes you can make for this room.')).toBeInTheDocument()
  })

  it('a manager sees Out of order and choosing it calls setRoomStatus', () => {
    h.session = { hotelId: 'h1', staff: { id: 'mgr', name: 'Bo', role: 'manager' } }
    h.rooms.rooms[0].status = 'dirty'
    renderBoard()
    fireEvent.click(screen.getAllByRole('button', { name: /^Room / })[0])
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByRole('button', { name: 'Being cleaned' })).toBeInTheDocument()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Out of order' }))
    expect(h.setRoomStatus).toHaveBeenCalledWith('h1', '101', 'out_of_order', 'mgr', {
      from: 'dirty',
      role: 'manager',
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a receptionist can mark an occupied room dirty', () => {
    h.rooms.rooms[0].status = 'occupied'
    renderBoard()
    fireEvent.click(screen.getAllByRole('button', { name: /^Room / })[0])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dirty' }))
    expect(h.setRoomStatus).toHaveBeenCalledWith('h1', '101', 'dirty', 'rec', { from: 'occupied', role: 'reception' })
  })
})

describe('RoomBoard errors', () => {
  const managerOnDirty = () => {
    h.session = { hotelId: 'h1', staff: { id: 'mgr', name: 'Bo', role: 'manager' } }
    h.rooms.rooms[0].status = 'dirty'
  }

  it.each([
    ['notAllowed', 'Your role cannot make that status change.'],
    ['badTransition', 'That status change is not allowed for this room.'],
    ['noRoom', 'That room no longer exists.'],
    ['unavailable', 'Could not save the status change. Try again.'],
  ])('a %s rejection shows its board.error message', async (code, text) => {
    managerOnDirty()
    h.setRoomStatus.mockImplementationOnce(async () => {
      throw Object.assign(new Error(code), { code })
    })
    renderBoard()
    fireEvent.click(screen.getAllByRole('button', { name: /^Room / })[0])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Out of order' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })
})

describe('RoomBoard dialog accessibility', () => {
  const openFirst = () => {
    const tile = screen.getAllByRole('button', { name: /^Room / })[0]
    tile.focus()
    fireEvent.click(tile)
    return tile
  }

  it('moves focus to the first button when the sheet opens', () => {
    h.session = { hotelId: 'h1', staff: { id: 'mgr', name: 'Bo', role: 'manager' } }
    h.rooms.rooms[0].status = 'dirty'
    renderBoard()
    openFirst()
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByRole('button', { name: 'Being cleaned' })).toHaveFocus()
  })

  it('traps Tab inside the sheet in both directions', () => {
    h.session = { hotelId: 'h1', staff: { id: 'mgr', name: 'Bo', role: 'manager' } }
    h.rooms.rooms[0].status = 'dirty'
    renderBoard()
    openFirst()
    const sheet = screen.getByRole('dialog')
    const first = within(sheet).getByRole('button', { name: 'Being cleaned' })
    const last = within(sheet).getByRole('button', { name: 'Cancel' })
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(first).toHaveFocus()
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
  })

  it('makes the background inert while open and restores focus to the tile on close', () => {
    const { container } = renderBoard()
    const tile = openFirst()
    expect(container).toHaveAttribute('inert')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(container).not.toHaveAttribute('inert')
    expect(tile).toHaveFocus()
  })

  it('Escape closes the sheet and restores focus', () => {
    renderBoard()
    const tile = openFirst()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(tile).toHaveFocus()
  })

  it('closes the sheet with a notice when the open room disappears', () => {
    const { rerender, container } = renderBoard()
    openFirst()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    h.rooms = { ...h.rooms, rooms: h.rooms.rooms.slice(1) }
    rerender(
      <MemoryRouter>
        <RoomBoard />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('That room was removed, so its sheet was closed.')
    expect(container).not.toHaveAttribute('inert')
  })
})

describe('RoomBoard walk-in check-in', () => {
  const openRoom = (name) => {
    const tile = screen.getByRole('button', { name })
    tile.focus()
    fireEvent.click(tile)
    return tile
  }
  const fillAndSubmit = () => {
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Phone number'), { target: { value: '0803 123 4567' } })
    fireEvent.change(within(dialog).getByLabelText('Full name'), { target: { value: 'Ada Obi' } })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Guest agrees' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Check in' }))
  }

  beforeEach(() => {
    h.walkIn.mockReset()
    h.walkIn.mockImplementation(async () => ({ id: 'b1', committed: new Promise(() => {}) }))
  })

  it('offers Check in on a vacant clean room and opens the walk-in sheet with the room type rate', () => {
    renderBoard()
    openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    const sheet = screen.getByRole('dialog')
    expect(sheet).toHaveAccessibleName('Check in room 101')
    expect(within(sheet).getByLabelText('Rate per night (₦)')).toHaveValue('15000')
  })

  it('offers Check in on an inspected room', () => {
    renderBoard()
    openRoom(/^Room 105,/)
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' })).toBeInTheDocument()
  })

  it.each([
    ['Room 102,', 'occupied'],
    ['Room 103,', 'dirty'],
    ['Room 104,', 'being cleaned'],
    ['Room 106,', 'out of order'],
  ])('does not offer Check in on %s (%s)', (prefix) => {
    renderBoard()
    openRoom(new RegExp(`^${prefix}`))
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Check in' })).toBeNull()
  })

  it('closes the sheet once queued, while committed is pending, and says Saved on this phone', async () => {
    renderBoard()
    openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    fillAndSubmit()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(h.walkIn).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Room 101 checked in. Saved on this phone.')
  })

  it('says saved only once the server acknowledged', async () => {
    let ack
    h.walkIn.mockImplementation(async () => ({ id: 'b1', committed: new Promise((r) => { ack = r }) }))
    renderBoard()
    openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    fillAndSubmit()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('status')).not.toHaveTextContent('checked in and saved')
    ack()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Room 101 checked in and saved.'))
  })

  it('shows an alert when the queued check-in is later rejected', async () => {
    h.walkIn.mockImplementation(async () => ({ id: 'b1', committed: Promise.reject(new Error('denied')) }))
    renderBoard()
    openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    fillAndSubmit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Room 101 check-in could not be saved')
  })

  it('offers Record payment now after a walk-in, linking to the new stay with the payment form open', async () => {
    renderBoard()
    openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    fillAndSubmit()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const link = within(screen.getByRole('status')).getByRole('link', { name: 'Record payment now' })
    expect(link.getAttribute('href')).toMatch(/stay\/b1\?pay=1$/)
  })

  it('does not offer Record payment now when the check-in was rejected', async () => {
    h.walkIn.mockImplementation(async () => ({ id: 'b1', committed: Promise.reject(new Error('denied')) }))
    renderBoard()
    openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    fillAndSubmit()
    await screen.findByRole('alert')
    expect(screen.queryByRole('link', { name: 'Record payment now' })).toBeNull()
  })

  it('Cancel returns focus to the room tile', () => {
    renderBoard()
    const tile = openRoom(/^Room 101,/)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Check in' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(tile).toHaveFocus()
  })
})

describe('RoomBoard badges', () => {
  const today = lagosToday()
  const stay = (over) => ({
    id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', roomId: '102', arrival: addDays(today, -1), departure: addDays(today, 2),
    status: 'in_house', ...over,
  })
  const reported = { id: 'p1', kind: 'payment', method: 'transfer', amountKobo: 500000, bookingId: 'b1', clientAt: 1 }
  const tile = (n) => screen.getByRole('button', { name: new RegExp(`^Room ${n},`) })

  it('shows the guest and the leaving date on an occupied room', () => {
    h.bookings = { bookings: [stay()], loading: false, error: null }
    renderBoard()
    expect(within(tile(102)).getByText(`Ada Obi · leaves ${addDays(today, 2)}`)).toBeVisible()
  })

  it('shows Arriving today with the guest for a reserved arrival', () => {
    h.bookings = { bookings: [stay({ id: 'b2', roomId: '101', status: 'reserved', arrival: today })], loading: false, error: null }
    renderBoard()
    expect(within(tile(101)).getByText('Arriving today: Ada Obi')).toBeVisible()
  })

  it('shows Awaiting payment confirmation as text when the rule is on and a payment is reported', () => {
    h.bookings = { bookings: [stay()], loading: false, error: null }
    h.ledger = { entries: [reported], loading: false, error: null }
    renderBoard()
    expect(within(tile(102)).getByText('Awaiting payment confirmation')).toBeVisible()
  })

  it('does not show it when the rule is off, or when nothing is reported', () => {
    h.bookings = { bookings: [stay()], loading: false, error: null }
    h.ledger = { entries: [reported], loading: false, error: null }
    h.settings = { ...DEFAULT_SETTINGS, roomReadyAfterVerified: false }
    const { unmount } = renderBoard()
    expect(screen.queryByText('Awaiting payment confirmation')).toBeNull()
    unmount()
    h.settings = null
    h.ledger = { entries: [], loading: false, error: null }
    renderBoard()
    expect(screen.queryByText('Awaiting payment confirmation')).toBeNull()
  })

  it('shows Double booked as text on a room with two overlapping active bookings', () => {
    h.bookings = {
      bookings: [
        stay({ id: 'b1', roomId: '101', status: 'reserved', arrival: addDays(today, 3), departure: addDays(today, 5) }),
        stay({ id: 'b2', ref: 'FD-0002', roomId: '101', status: 'reserved', arrival: addDays(today, 4), departure: addDays(today, 6) }),
      ],
      loading: false,
      error: null,
    }
    renderBoard()
    expect(within(tile(101)).getByText('Double booked')).toBeVisible()
    expect(screen.getAllByText('Double booked')).toHaveLength(1)
  })

  it('tapping an occupied room with a stay opens its stay page', () => {
    h.bookings = { bookings: [stay()], loading: false, error: null }
    render(
      <MemoryRouter initialEntries={['/host/os/board']}>
        <Routes>
          <Route path="/host/os/board" element={<RoomBoard />} />
          <Route path="/host/os/stay/:id" element={<p>STAY_OPENED</p>} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(tile(102))
    expect(screen.getByText('STAY_OPENED')).toBeInTheDocument()
  })
})
