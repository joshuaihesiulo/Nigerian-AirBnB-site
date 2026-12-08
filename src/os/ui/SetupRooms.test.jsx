import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const h = vi.hoisted(() => ({
  session: null,
  rooms: { rooms: [], loading: false, fromCache: false },
  types: { types: [], loading: false },
  addRoom: vi.fn(async () => {}),
  addRoomType: vi.fn(async () => {}),
  tracked: [],
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/setupActions', () => ({
  addRoom: (...a) => h.addRoom(...a),
  addRoomType: (...a) => h.addRoomType(...a),
}))
vi.mock('../state/useSyncStatus', () => ({
  trackWrite: (p) => {
    h.tracked.push(p)
    return p
  },
}))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => h.types }))

import { SetupRooms } from './SetupRooms'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  h.addRoom.mockReset()
  h.addRoom.mockImplementation(async () => {})
  h.addRoomType.mockReset()
  h.addRoomType.mockImplementation(async () => {})
  h.tracked = []
  h.session = { hotelId: 'h1', staff: { id: 'mgr', name: 'Bo', role: 'manager' } }
  h.types = { types: [{ id: 'standard', name: 'Standard', rateKobo: 2500000, capacity: 2 }], loading: false }
  h.rooms = {
    rooms: [{ id: '101', number: '101', floor: 1, typeId: 'standard', status: 'vacant_clean' }],
    loading: false,
    fromCache: false,
  }
})

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const fillRoom = (number) => {
  fill('Room number', number)
  fill('Floor', '1')
  fill('Room type', 'standard')
}

describe('SetupRooms', () => {
  it('is for owner and manager only', () => {
    h.session = { hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }
    render(<SetupRooms />)
    expect(screen.getByText('Only a manager or owner can set up rooms.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Room number')).toBeNull()
  })

  it.each([
    ['loading', { rooms: [], loading: true, fromCache: true }],
    ['cache only', { rooms: [], loading: false, fromCache: true }],
  ])('disables the add-room form while rooms are %s', (_name, rooms) => {
    h.rooms = rooms
    render(<SetupRooms />)
    expect(screen.getByLabelText('Room number')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add room' })).toBeDisabled()
    expect(
      screen.getByText('Checking the rooms already saved for this hotel. Adding rooms needs the internet.'),
    ).toBeInTheDocument()
    fireEvent.submit(screen.getByRole('button', { name: 'Add room' }).closest('form'))
    expect(h.addRoom).not.toHaveBeenCalled()
  })

  it('stays enabled through a brief drop to cache after the server answered', () => {
    const { rerender } = render(<SetupRooms />)
    expect(screen.getByLabelText('Room number')).not.toBeDisabled()
    h.rooms = { ...h.rooms, fromCache: true }
    rerender(<SetupRooms />)
    expect(screen.getByLabelText('Room number')).not.toBeDisabled()
    // A different hotel must be confirmed again.
    h.session = { ...h.session, hotelId: 'h2' }
    rerender(<SetupRooms />)
    expect(screen.getByLabelText('Room number')).toBeDisabled()
  })

  it('enables the add-room form once the server answered', () => {
    render(<SetupRooms />)
    expect(screen.getByLabelText('Room number')).not.toBeDisabled()
    expect(screen.queryByText(/Checking the rooms already saved/)).toBeNull()
  })

  it('rejects a duplicate room number with an inline message', () => {
    render(<SetupRooms />)
    fillRoom(' 101 ')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Room 101 already exists.')
    expect(h.addRoom).not.toHaveBeenCalled()
  })

  it('rejects a duplicate that differs only in case', () => {
    h.rooms.rooms = [{ id: '12A', number: '12A', floor: 1, typeId: 'standard', status: 'vacant_clean' }]
    render(<SetupRooms />)
    fillRoom('12a')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Room 12A already exists.')
    expect(h.addRoom).not.toHaveBeenCalled()
  })

  it('adds a new room with the number as its id', () => {
    render(<SetupRooms />)
    fillRoom('102')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(h.addRoom).toHaveBeenCalledWith(
      { hotelId: 'h1', staffId: 'mgr', deviceId: 'dev1' },
      { number: '102', floor: 1, typeId: 'standard' },
    )
  })

  it('normalises the room number to upper case for both id and number', () => {
    render(<SetupRooms />)
    fillRoom('b-12a')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(h.addRoom).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ number: 'B-12A' }))
  })

  it('says "Saved on this phone" until the server confirms, then the saved message', async () => {
    const d = deferred()
    h.addRoom.mockImplementation(() => d.promise)
    render(<SetupRooms />)
    fillRoom('102')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(h.tracked).toEqual([d.promise])
    expect(screen.getByText('Saved on this phone')).toBeInTheDocument()
    expect(screen.queryByText('Added. It shows on the board now.')).toBeNull()
    await act(async () => d.resolve())
    expect(screen.getByText('Added. It shows on the board now.')).toBeInTheDocument()
    expect(screen.queryByText('Saved on this phone')).toBeNull()
  })

  it('shows the save error if the server rejects the room', async () => {
    const d = deferred()
    h.addRoom.mockImplementation(() => d.promise)
    render(<SetupRooms />)
    fillRoom('102')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    await act(async () => d.reject(new Error('permission-denied')))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Try again.')
    expect(screen.queryByText('Added. It shows on the board now.')).toBeNull()
  })

  it('adds a room type with the rate in kobo, and confirms only after the server', async () => {
    const d = deferred()
    h.addRoomType.mockImplementation(() => d.promise)
    render(<SetupRooms />)
    fill('Type name', 'Deluxe')
    fill('Rate per night (₦)', '40000')
    fill('Guests', '3')
    fireEvent.click(screen.getByRole('button', { name: 'Add room type' }))
    expect(h.addRoomType).toHaveBeenCalledWith(
      { hotelId: 'h1', staffId: 'mgr', deviceId: 'dev1' },
      { name: 'Deluxe', rateKobo: 4000000, capacity: 3 },
    )
    expect(h.tracked).toEqual([d.promise])
    expect(screen.queryByText('Added. It shows on the board now.')).toBeNull()
    await act(async () => d.resolve())
    expect(screen.getByText('Added. It shows on the board now.')).toBeInTheDocument()
  })

  it('rejects a duplicate room type name regardless of case', () => {
    render(<SetupRooms />)
    fill('Type name', ' standard ')
    fill('Rate per night (₦)', '100')
    fill('Guests', '2')
    fireEvent.click(screen.getByRole('button', { name: 'Add room type' }))
    expect(screen.getByRole('alert')).toHaveTextContent('A room type called standard already exists.')
    expect(h.addRoomType).not.toHaveBeenCalled()
  })

  it.each(['1e3', '12.345', '0x10', 'abc'])('rejects the rate "%s" instead of guessing', (rate) => {
    render(<SetupRooms />)
    fill('Type name', 'Deluxe')
    fill('Rate per night (₦)', rate)
    fill('Guests', '3')
    fireEvent.click(screen.getByRole('button', { name: 'Add room type' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a rate of 0 or more.')
    expect(h.addRoomType).not.toHaveBeenCalled()
  })

  it('rejects an invalid rate inline', () => {
    render(<SetupRooms />)
    fill('Type name', 'Deluxe')
    fill('Rate per night (₦)', '-5')
    fill('Guests', '3')
    fireEvent.click(screen.getByRole('button', { name: 'Add room type' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a rate of 0 or more.')
    expect(h.addRoomType).not.toHaveBeenCalled()
  })
})
