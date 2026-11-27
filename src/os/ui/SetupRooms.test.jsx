import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const h = vi.hoisted(() => ({
  session: null,
  rooms: { rooms: [], loading: false, fromCache: false },
  types: { types: [], loading: false },
  setDoc: vi.fn(async () => {}),
  addDoc: vi.fn(async () => {}),
}))

vi.mock('../firebase/client', () => ({ db: {} }))
vi.mock('../firebase/refs', () => ({
  roomDoc: (hotelId, roomId) => ({ path: `hotels/${hotelId}/rooms/${roomId}` }),
  roomTypesCol: (hotelId) => ({ path: `hotels/${hotelId}/roomTypes` }),
}))
vi.mock('firebase/firestore', () => ({
  setDoc: (...a) => h.setDoc(...a),
  addDoc: (...a) => h.addDoc(...a),
  serverTimestamp: () => 'SERVER_TS',
}))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => h.types }))

import { SetupRooms } from './SetupRooms'

beforeEach(() => {
  h.setDoc.mockClear()
  h.addDoc.mockClear()
  h.session = { hotelId: 'h1', staff: { id: 'mgr', name: 'Bo', role: 'manager' } }
  h.types = { types: [{ id: 'standard', name: 'Standard', rateKobo: 2500000, capacity: 2 }], loading: false }
  h.rooms = {
    rooms: [{ id: '101', number: '101', floor: 1, typeId: 'standard', status: 'vacant_clean' }],
    loading: false,
    fromCache: false,
  }
})

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('SetupRooms', () => {
  it('is for owner and manager only', () => {
    h.session = { hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }
    render(<SetupRooms />)
    expect(screen.getByText('Only a manager or owner can set up rooms.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Room number')).toBeNull()
  })

  it('rejects a duplicate room number with an inline message', () => {
    render(<SetupRooms />)
    fill('Room number', ' 101 ')
    fill('Floor', '1')
    fill('Room type', 'standard')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Room 101 already exists.')
    expect(h.setDoc).not.toHaveBeenCalled()
  })

  it('adds a new room with the number as its id', () => {
    render(<SetupRooms />)
    fill('Room number', '102')
    fill('Floor', '1')
    fill('Room type', 'standard')
    fireEvent.click(screen.getByRole('button', { name: 'Add room' }))
    expect(h.setDoc).toHaveBeenCalledWith(
      { path: 'hotels/h1/rooms/102' },
      { number: '102', floor: 1, typeId: 'standard', status: 'vacant_clean', updatedAt: 'SERVER_TS', updatedBy: 'mgr' },
    )
  })

  it('adds a room type with the rate in kobo', () => {
    render(<SetupRooms />)
    fill('Type name', 'Deluxe')
    fill('Rate per night (₦)', '40000')
    fill('Guests', '3')
    fireEvent.click(screen.getByRole('button', { name: 'Add room type' }))
    expect(h.addDoc).toHaveBeenCalledWith(
      { path: 'hotels/h1/roomTypes' },
      { name: 'Deluxe', rateKobo: 4000000, capacity: 3, createdAt: 'SERVER_TS', createdBy: 'mgr' },
    )
  })

  it('rejects an invalid rate inline', () => {
    render(<SetupRooms />)
    fill('Type name', 'Deluxe')
    fill('Rate per night (₦)', '-5')
    fill('Guests', '3')
    fireEvent.click(screen.getByRole('button', { name: 'Add room type' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a rate of 0 or more.')
    expect(h.addDoc).not.toHaveBeenCalled()
  })
})
