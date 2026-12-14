import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const h = vi.hoisted(() => ({
  session: null,
  rooms: { rooms: [], loading: false, fromCache: false },
  types: { types: [], loading: false },
  bookings: { bookings: [], loading: false },
  importReservations: vi.fn(),
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => h.types }))
vi.mock('../state/useBookings', () => ({ useBookings: () => h.bookings }))
vi.mock('../state/importActions', () => ({ importReservations: (...a) => h.importReservations(...a) }))
vi.mock('../domain/dates', async (orig) => ({ ...(await orig()), lagosToday: () => '2026-12-14' }))

import { ImportReservations } from './ImportReservations'

const HEAD = 'guest_name,phone,room,arrival,departure\n'
const CSV =
  HEAD +
  'Ada Obi,08012345678,101,2026-12-20,2026-12-22\n' +
  'Bola,08022222222,101,2026-12-21,2026-12-23\n' +
  'Chi,08033333333,999,2026-12-21,2026-12-23\n'

beforeEach(() => {
  h.importReservations.mockReset().mockImplementation(async (_h, rows) => ({
    created: rows.length, failed: [], committed: Promise.resolve({ saved: rows.length, failed: 0 }),
  }))
  h.session = { hotelId: 'h1', deviceRole: 'founder', staff: { id: 'own', name: 'Ola', role: 'owner' } }
  h.types = { types: [{ id: 'std', name: 'Standard', rateKobo: 2500000, capacity: 2 }], loading: false }
  h.rooms = { rooms: [{ id: '101', number: '101', typeId: 'std' }], loading: false, fromCache: false }
  h.bookings = { bookings: [], loading: false }
})

const paste = (text) => fireEvent.change(screen.getByLabelText('Or paste the rows here'), { target: { value: text } })
const check = () => fireEvent.click(screen.getByRole('button', { name: 'Check the file' }))

describe('ImportReservations', () => {
  it('is refused for reception and for a non-owner device', () => {
    h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'r', name: 'Ada', role: 'reception' } }
    const { unmount } = render(<ImportReservations />)
    expect(screen.getByText('Only a manager or owner can import reservations.')).toBeInTheDocument()
    unmount()
    h.session = { hotelId: 'h1', deviceRole: 'reception', staff: { id: 'm', name: 'Mo', role: 'manager' } }
    render(<ImportReservations />)
    expect(screen.getByText(/use the owner device/i)).toBeInTheDocument()
  })
  it('previews ready rows, conflicts and errors separately', () => {
    render(<ImportReservations />)
    paste(CSV)
    check()
    expect(screen.getByText(/1 reservation ready/i)).toBeInTheDocument()
    expect(screen.getByText(/1 conflict/i)).toBeInTheDocument()
    expect(screen.getByText(/Row 3: .*clashes with row 2/i)).toBeInTheDocument()
    expect(screen.getByText(/Row 4: .*no room with that number/i)).toBeInTheDocument()
    expect(h.importReservations).not.toHaveBeenCalled()
  })
  it('flags a clash with an existing booking by its reference', () => {
    h.bookings = {
      bookings: [{ id: 'b1', ref: 'FD-0007', roomId: '101', arrival: '2026-12-19', departure: '2026-12-21', status: 'reserved' }],
      loading: false,
    }
    render(<ImportReservations />)
    paste(HEAD + 'Ada,08012345678,101,2026-12-20,2026-12-22\n')
    check()
    expect(screen.getByText(/FD-0007/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Import \d+ reservation/ })).toBeNull()
  })
  it('confirm sends only the ready rows once and reports counts', async () => {
    render(<ImportReservations />)
    paste(CSV)
    check()
    const btn = screen.getByRole('button', { name: 'Import 1 reservation' })
    await act(async () => {
      fireEvent.click(btn)
      fireEvent.click(btn)
    })
    expect(h.importReservations).toHaveBeenCalledTimes(1)
    const [hotel, rows, ctx] = h.importReservations.mock.calls[0]
    expect(hotel).toBe('h1')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ roomId: '101', guest: { name: 'Ada Obi', phone: '2348012345678' } })
    expect(ctx).toMatchObject({ staffId: 'own', deviceId: 'dev1' })
    expect(await screen.findByText(/1 reservation saved/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Or paste the rows here')).toHaveValue('')
  })
  it('lists rows the action refused', async () => {
    h.importReservations.mockImplementation(async () => ({
      created: 0, failed: [{ line: 2, code: 'roomNotFree' }], committed: Promise.resolve({ saved: 0, failed: 0 }),
    }))
    render(<ImportReservations />)
    paste(CSV)
    check()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Import 1 reservation' })))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Row 2: .*not free/i)
  })
  it('waits while rooms or bookings are loading', () => {
    h.bookings = { bookings: [], loading: true }
    render(<ImportReservations />)
    expect(screen.getByText(/still loading/i)).toBeInTheDocument()
    paste(CSV)
    check()
    expect(screen.queryByRole('button', { name: /Import \d+ reservation/ })).toBeNull()
  })
  it('is blocked in practice mode', () => {
    h.session = { ...h.session, practice: true }
    render(<ImportReservations />)
    expect(screen.getByText(/not available in practice mode/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Or paste the rows here')).toBeNull()
  })
  it('refuses pasted text over 1 MB without a preview', () => {
    render(<ImportReservations />)
    paste('x'.repeat(1024 * 1024 + 1))
    check()
    expect(screen.getByText(/too big/i)).toBeInTheDocument()
    expect(screen.queryByText(/reservations? ready/i)).toBeNull()
  })
  it('offers a template with only the header row', () => {
    render(<ImportReservations />)
    const link = screen.getByRole('link', { name: 'Download a blank template' })
    expect(link).toHaveAttribute('download', 'reservations-template.csv')
    expect(decodeURIComponent(link.getAttribute('href'))).toContain('guest_name,phone,room,arrival,departure')
  })
})
