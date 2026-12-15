import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const NOW = Date.parse('2026-12-02T12:00:00Z')
const h = vi.hoisted(() => ({
  shifts: { openShift: null, recent: [], loading: false },
  entries: [],
  ledger: { loading: false, error: null },
  open: vi.fn(),
  close: vi.fn(),
}))

vi.mock('../firebase/client', () => ({ auth: { currentUser: { uid: 'me' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', role: 'reception' } }) }))
vi.mock('../state/useShifts', () => ({ useShifts: () => h.shifts }))
vi.mock('../state/useLedger', () => ({ useLedger: () => ({ entries: h.entries, all: h.entries, ...h.ledger }) }))
vi.mock('../state/useNow', () => ({ useNow: () => NOW }))
vi.mock('../state/shiftActions', () => ({
  openShift: (...a) => h.open(...a),
  closeShift: (...a) => h.close(...a),
}))

import { ShiftPage } from './ShiftPage'

const view = () => render(<MemoryRouter><ShiftPage /></MemoryRouter>)
const open = { id: 'sh1', status: 'open', openedAt: NOW - 3600000, openingCashKobo: 1000000, deviceId: 'me' }
const pay = (id, method, amountKobo, extra = {}) => ({ id, kind: 'payment', method, amountKobo, clientAt: NOW - 1800000, deviceId: 'me', bookingId: 'b1', ...extra })

beforeEach(() => {
  h.shifts = { openShift: null, recent: [], loading: false }
  h.entries = []
  h.ledger = { loading: false, error: null }
  h.open.mockReset()
  h.close.mockReset()
  h.open.mockResolvedValue({ id: 'x', committed: new Promise(() => {}) })
  h.close.mockResolvedValue({ id: 'x', committed: new Promise(() => {}) })
})

describe('ShiftPage loading (fix wave)', () => {
  it("does not offer to open a shift until this device's shifts have loaded", () => {
    h.shifts = { openShift: null, recent: [], loading: true }
    view()
    expect(screen.queryByRole('button', { name: 'Open shift' })).toBeNull()
    expect(screen.getByText('Loading shifts…')).toBeInTheDocument()
  })

  it('does not offer to open a shift when the shifts could not be read', () => {
    h.shifts = { openShift: null, recent: [], loading: false, error: 'unavailable' }
    view()
    expect(screen.queryByRole('button', { name: 'Open shift' })).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not read the shifts on this device')
  })

  it('cannot close while the ledger is still loading', () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    h.ledger = { loading: true, error: null }
    view()
    expect(screen.getByRole('button', { name: 'Close shift' })).toBeDisabled()
    expect(screen.getByText(/Still loading this shift.s payments/)).toBeInTheDocument()
  })

  it('cannot close when the ledger could not be read', () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    h.ledger = { loading: false, error: 'unavailable' }
    view()
    expect(screen.getByRole('button', { name: 'Close shift' })).toBeDisabled()
    expect(screen.getByText(/Could not read this shift.s payments/)).toBeInTheDocument()
  })
})

describe('ShiftPage', () => {
  it('with no open shift offers to open one and queues the float', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/Cash in the drawer now/), { target: { value: '10000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Open shift' }))
    await waitFor(() => expect(h.open).toHaveBeenCalledTimes(1))
    expect(h.open.mock.calls[0][1]).toEqual({ openingCashKobo: 1000000 })
  })

  it('rejects a blank opening amount without calling the action', () => {
    view()
    fireEvent.click(screen.getByRole('button', { name: 'Open shift' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(h.open).not.toHaveBeenCalled()
  })

  it('shows expected cash, per-method totals and says Short by when the count is under', () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    h.entries = [pay('p1', 'cash', 500000), pay('p2', 'transfer', 2000000)]
    view()
    expect(screen.getByText('Cash that should be in the drawer: ₦15,000')).toBeInTheDocument()
    expect(screen.getByText('Transfer received: ₦20,000')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Cash you counted/), { target: { value: '14500' } })
    expect(screen.getByText('Short by ₦500')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Cash you counted/), { target: { value: '15500' } })
    expect(screen.getByText('Over by ₦500')).toBeInTheDocument()
  })

  it('lists this device\'s unverified payments linking to their stay', () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    h.entries = [pay('p2', 'transfer', 2000000)]
    view()
    expect(screen.getByRole('link', { name: 'Transfer ₦20,000' })).toHaveAttribute('href', '/stay/b1')
  })

  it('with no payments shows zero totals and Cash matches at the float', () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    view()
    expect(screen.getByText('Cash received: ₦0')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Cash you counted/), { target: { value: '10000' } })
    expect(screen.getByText('Cash matches')).toBeInTheDocument()
  })

  it('a double tap on Close shift commits one batch', async () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    view()
    fireEvent.change(screen.getByLabelText(/Cash you counted/), { target: { value: '10000' } })
    fireEvent.change(screen.getByLabelText(/Your PIN/), { target: { value: '3333' } })
    const btn = screen.getByRole('button', { name: 'Close shift' })
    fireEvent.click(btn)
    fireEvent.click(btn)
    await waitFor(() => expect(h.close).toHaveBeenCalledTimes(1))
    expect(h.close.mock.calls[0][2]).toMatchObject({ countedCashKobo: 1000000, pin: '3333' })
  })

  it('shows a wrong PIN as an alert and lets the user try again', async () => {
    h.shifts = { openShift: open, recent: [], loading: false }
    h.close.mockRejectedValueOnce(Object.assign(new Error('wrongPin'), { code: 'wrongPin' }))
    view()
    fireEvent.change(screen.getByLabelText(/Cash you counted/), { target: { value: '10000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close shift' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That PIN is not right.')
    expect(screen.getByRole('button', { name: 'Close shift' })).not.toBeDisabled()
  })

  it('history rows show times and the difference, never staff names', () => {
    h.shifts = {
      openShift: null,
      recent: [{ id: 'a', status: 'closed', openedBy: 'ada-id', signedOffBy: 'ada-id', openedAt: NOW - 7200000, closedAt: NOW - 3600000, countedCashKobo: 900000, expectedCashKobo: 1000000 }],
      loading: false,
    }
    const { container } = view()
    expect(screen.getByText(/Short by ₦1,000/)).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/ada/i)
  })
})
