import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ROOM_STATUSES, statusLabel } from '../domain/roomStatus'

const h = vi.hoisted(() => ({
  session: null,
  rooms: { rooms: [], loading: false, fromCache: false },
  setRoomStatus: vi.fn(async () => {}),
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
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
