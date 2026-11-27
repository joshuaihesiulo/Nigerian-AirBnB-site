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

  it('a receptionist does not see the Out of order option', () => {
    h.rooms.rooms[0].status = 'dirty'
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
