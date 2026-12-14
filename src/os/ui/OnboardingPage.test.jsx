import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({
  session: null,
  rooms: [],
  types: [],
  hotel: null,
  devices: [],
  bookings: [],
  checklist: { manual: {}, paperChecks: {}, staffCount: 0, loading: false },
  setItem: vi.fn(),
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: h.rooms, loading: false }) }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => ({ types: h.types, loading: false }) }))
vi.mock('../state/useHotel', () => ({ useHotel: () => ({ hotel: h.hotel, loading: false }) }))
vi.mock('../state/useDevices', () => ({ useDevices: () => ({ devices: h.devices, loading: false }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings, loading: false }) }))
vi.mock('../state/useChecklist', () => ({ useChecklist: () => h.checklist }))
vi.mock('../state/checklistActions', () => ({ setChecklistItem: (...a) => h.setItem(...a) }))

import { OnboardingPage } from './OnboardingPage'

const view = () => render(<MemoryRouter><OnboardingPage /></MemoryRouter>)
const steps = () => screen.queryAllByRole('listitem').filter((li) => li.hasAttribute('data-step'))
const stepByTitle = (title) => steps().find((li) => within(li).queryByRole('heading', { name: title }))

beforeEach(() => {
  h.setItem.mockReset().mockResolvedValue({ id: 'practiceTried', committed: Promise.resolve() })
  h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'own', name: 'Ola', role: 'owner' } }
  h.rooms = []
  h.types = []
  h.hotel = null
  h.devices = []
  h.bookings = []
  h.checklist = { manual: {}, paperChecks: {}, staffCount: 0, loading: false }
})

describe('OnboardingPage', () => {
  it('shows seven ordered steps, all not done for a new hotel, each with text status', () => {
    view()
    const list = steps()
    expect(list).toHaveLength(7)
    const titles = list.map((li) => within(li).getByRole('heading').textContent.replace(/^\d+\.\s/, ''))
    expect(titles).toEqual([
      'Rooms and rates', 'Staff and PINs', 'Hotel details', 'Existing reservations', 'Practice mode', 'First real check-in', 'Daily paper check',
    ])
    for (const li of list) expect(within(li).getByText('Not done')).toBeInTheDocument()
    expect(screen.getByText(/0 of 7 steps done/i)).toBeInTheDocument()
  })

  it('step status follows the hotel data', () => {
    h.rooms = [{ id: '101' }]
    h.types = [{ id: 'std', rateKobo: 2500000 }]
    h.hotel = { settings: { a: 1 } }
    h.checklist = { manual: { practiceTried: true }, paperChecks: { '2026-12-14': {} }, staffCount: 2, loading: false }
    h.bookings = [
      { id: 'b1', source: 'phone', status: 'reserved' },
      { id: 'b2', source: 'walk_in', status: 'in_house' },
    ]
    view()
    for (const li of steps()) expect(within(li).getByText('Done')).toBeInTheDocument()
    expect(screen.getByText(/7 of 7 steps done/i)).toBeInTheDocument()
  })

  it('rooms need rates too, and a walk-in alone is not an imported reservation', () => {
    h.rooms = [{ id: '101' }]
    h.types = [{ id: 'std', rateKobo: 0 }]
    h.bookings = [{ id: 'b2', source: 'walk_in', status: 'reserved' }]
    view()
    expect(within(stepByTitle('Rooms and rates')).getByText('Not done')).toBeInTheDocument()
    expect(within(stepByTitle('Existing reservations')).getByText('Not done')).toBeInTheDocument()
    expect(within(stepByTitle('First real check-in')).getByText('Not done')).toBeInTheDocument()
  })

  it('links each step to its screen', () => {
    view()
    const href = (name) => screen.getByRole('link', { name }).getAttribute('href')
    expect(href('Set up rooms and rates')).toBe('/setup')
    expect(href('Import rooms from a file')).toBe('/import/rooms')
    expect(href('Manage staff and PINs')).toBe('/staff')
    expect(href('Open hotel settings')).toBe('/settings')
    expect(href('Import reservations from a file')).toBe('/import/reservations')
    expect(href('Open the More page to start practice mode')).toBe('/more')
    expect(href('Open today lists')).toBe('/today')
    expect(href('Open the pilot checklist')).toBe('/founder')
    expect(href('Read our promises')).toBe('/promises')
  })

  it('tells reception to ask a manager and shows no links', () => {
    h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'r', name: 'Ada', role: 'reception' } }
    view()
    expect(screen.getByText('Only a manager or owner can use the setup guide.')).toBeInTheDocument()
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(steps()).toHaveLength(0)
  })

  it('shows a visible note when this is not the owner device', () => {
    h.session = { hotelId: 'h1', deviceRole: 'reception', staff: { id: 'm', name: 'Mo', role: 'manager' } }
    view()
    expect(screen.getByRole('note')).toHaveTextContent(/not the owner device/i)
    expect(screen.queryByRole('button', { name: /practice mode as done/i })).toBeNull()
  })

  it('has no such note on an owner device', () => {
    view()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('states what is true about mistakes in the first week', () => {
    view()
    const section = screen.getByRole('region', { name: 'If you make a mistake in the first week' })
    expect(within(section).getByText(/never edited or deleted/i)).toBeInTheDocument()
    expect(within(section).getByText(/reversal/i)).toBeInTheDocument()
    expect(within(section).getByText(/Move/)).toBeInTheDocument()
    expect(within(section).getByText(/Cancel/)).toBeInTheDocument()
  })

  it('lets the owner mark practice mode as tried, once per tap', async () => {
    view()
    const btn = screen.getByRole('button', { name: 'Mark practice mode as done' })
    await act(async () => {
      fireEvent.click(btn)
      fireEvent.click(btn)
    })
    expect(h.setItem).toHaveBeenCalledTimes(1)
    expect(h.setItem).toHaveBeenCalledWith(expect.objectContaining({ hotelId: 'h1', staffId: 'own', deviceId: 'dev1' }), 'practiceTried', true)
  })
})
