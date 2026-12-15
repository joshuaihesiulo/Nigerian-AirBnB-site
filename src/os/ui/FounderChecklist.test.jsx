import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const NOW = Date.parse('2026-12-02T12:00:00Z')
const h = vi.hoisted(() => ({
  session: { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'own', role: 'owner' } },
  rooms: [],
  types: [],
  hotel: null,
  devices: [],
  bookings: [],
  entries: [],
  checklist: { manual: {}, paperChecks: {}, staffCount: 0, loading: false },
  setItem: vi.fn(),
  savePaper: vi.fn(),
}))

vi.mock('../firebase/client', () => ({ auth: { currentUser: { uid: 'me' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: h.rooms }) }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => ({ types: h.types }) }))
vi.mock('../state/useHotel', () => ({ useHotel: () => ({ hotel: h.hotel, settings: {}, loading: false }) }))
vi.mock('../state/useDevices', () => ({ useDevices: () => ({ devices: h.devices, labels: {} }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings }) }))
vi.mock('../state/useLedger', () => ({ useLedger: () => ({ entries: h.entries, all: h.entries, loading: false }) }))
vi.mock('../state/useNow', () => ({ useNow: () => NOW }))
vi.mock('../state/useChecklist', () => ({ useChecklist: () => h.checklist }))
vi.mock('../state/checklistActions', () => ({
  setChecklistItem: (...a) => h.setItem(...a),
  savePaperCheck: (...a) => h.savePaper(...a),
}))

import { FounderChecklist } from './FounderChecklist'

beforeEach(() => {
  h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'own', role: 'owner' } }
  h.rooms = []
  h.types = []
  h.hotel = null
  h.devices = []
  h.bookings = []
  h.entries = []
  h.checklist = { manual: {}, paperChecks: {}, staffCount: 0, loading: false }
  h.setItem.mockReset()
  h.savePaper.mockReset()
  h.setItem.mockResolvedValue({ id: 'x', committed: new Promise(() => {}) })
  h.savePaper.mockResolvedValue({ id: 'x', committed: new Promise(() => {}) })
})

const row = (name) => screen.getByText(name).closest('li')

describe('FounderChecklist', () => {
  it('a reception device sees only the restricted message', () => {
    h.session = { hotelId: 'h1', deviceRole: 'reception', staff: { id: 'r', role: 'owner' } }
    render(<FounderChecklist />)
    expect(screen.getByText('Only the owner device can open this.')).toBeInTheDocument()
    expect(screen.queryByText('Rooms are set up')).toBeNull()
  })

  it('an empty hotel shows rooms, rates and staff as not done without errors', () => {
    render(<FounderChecklist />)
    for (const name of ['Rooms are set up', 'Every room type has a rate', 'At least two staff members have PINs']) {
      expect(row(name)).toHaveTextContent('Not done')
    }
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(11)
  })

  it('a set-up hotel shows auto items as done', () => {
    h.rooms = [{ id: 'r1' }]
    h.types = [{ id: 't1', rateKobo: 1000000 }]
    h.hotel = { id: 'h1', settings: { x: 1 } }
    h.devices = [{ id: 'd1' }]
    h.bookings = [{ id: 'b1', arrival: '2026-12-01', status: 'reserved' }]
    h.checklist = { ...h.checklist, staffCount: 3 }
    render(<FounderChecklist />)
    for (const name of ['Rooms are set up', 'Every room type has a rate', 'Hotel settings are saved', 'At least two staff members have PINs', 'At least one device is enrolled', 'A test check-in has been made']) {
      expect(row(name)).toHaveTextContent('Done')
    }
  })

  it('toggling a manual item calls setChecklistItem', async () => {
    render(<FounderChecklist />)
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done: Export everything tested' }))
    await waitFor(() => expect(h.setItem).toHaveBeenCalledTimes(1))
    expect(h.setItem.mock.calls[0][1]).toBe('exportTest')
    expect(h.setItem.mock.calls[0][2]).toBe(true)
  })

  it('a done manual item offers to mark it not done', async () => {
    h.checklist = { ...h.checklist, manual: { exportTest: true } }
    render(<FounderChecklist />)
    expect(row('Export everything tested')).toHaveTextContent('Done')
    fireEvent.click(screen.getByRole('button', { name: 'Mark as not done: Export everything tested' }))
    await waitFor(() => expect(h.setItem).toHaveBeenCalledWith(expect.anything(), 'exportTest', false))
  })

  it('the paper check shows a text difference and saves with system numbers', async () => {
    h.bookings = [
      { id: 'b1', arrival: '2026-12-02', status: 'reserved' },
      { id: 'b2', arrival: '2026-12-02', status: 'cancelled' },
      { id: 'b3', arrival: '2026-12-01', status: 'in_house' },
    ]
    h.entries = [{ id: 'p1', kind: 'payment', method: 'cash', amountKobo: 4500000, clientAt: NOW - 1000, deviceId: 'me' }]
    render(<FounderChecklist />)
    expect(screen.getByText(/System says: 1 guests arriving, ₦45,000 cash taken/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Cash on paper/), { target: { value: '40000' } })
    fireEvent.change(screen.getByLabelText('Guests on paper'), { target: { value: '1' } })
    expect(screen.getByText('Short by ₦5,000')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'counted twice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save paper check' }))
    await waitFor(() => expect(h.savePaper).toHaveBeenCalledTimes(1))
    expect(h.savePaper.mock.calls[0][1]).toEqual({
      day: '2026-12-02', paperGuests: 1, paperCashKobo: 4000000, systemGuests: 1, systemCashKobo: 4500000, note: 'counted twice',
    })
  })

  it('rejects a blank or negative paper amount without calling the action', () => {
    render(<FounderChecklist />)
    fireEvent.click(screen.getByRole('button', { name: 'Save paper check' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Guests on paper'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText(/Cash on paper/), { target: { value: '-5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save paper check' }))
    expect(h.savePaper).not.toHaveBeenCalled()
  })

  it('shows a saved paper check for today as text', () => {
    h.checklist = {
      ...h.checklist,
      paperChecks: { '2026-12-02': { day: '2026-12-02', paperGuests: 0, paperCashKobo: 0, systemGuests: 0, systemCashKobo: 0 } },
    }
    render(<FounderChecklist />)
    expect(screen.getByText('Saved for 2026-12-02')).toBeInTheDocument()
  })
})
