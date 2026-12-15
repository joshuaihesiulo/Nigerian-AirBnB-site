import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Monday 2026-12-14, noon in Lagos.
const NOW = Date.parse('2026-12-14T11:00:00Z')
const h = vi.hoisted(() => ({ role: 'manager', rooms: [], bookings: [], entries: [], audit: [], types: [], error: null, offline: false }))

vi.mock('firebase/firestore', () => ({
  getDocs: async () => ({ docs: [{ id: 's1', data: () => ({ name: 'Ada' }) }] }),
}))
vi.mock('../firebase/refs', () => ({ staffCol: () => ({}) }))
vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: 's', role: h.role } }) }))
vi.mock('../state/useRooms', () => ({ useRooms: () => ({ rooms: h.rooms, loading: false }) }))
vi.mock('../state/useBookings', () => ({ useBookings: () => ({ bookings: h.bookings, loading: false, error: h.error }) }))
vi.mock('../state/useLedger', () => ({ useLedger: () => ({ entries: h.entries, loading: false }) }))
vi.mock('../state/useAudit', () => ({ useAudit: () => ({ entries: h.audit, loading: false }) }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => ({ types: h.types, loading: false }) }))
vi.mock('../state/useSyncStatus', () => ({ useSyncStatus: () => ({ offline: h.offline }) }))
vi.mock('../state/useNow', () => ({ useNow: () => NOW }))

import { InsightsPage } from './InsightsPage'
import { MORE_LINKS } from './moreLinks'

const view = () => render(<MemoryRouter><InsightsPage /></MemoryRouter>)
const rooms = (n) => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, number: String(i + 1), status: 'vacant_clean' }))

beforeEach(() => {
  h.role = 'manager'
  h.rooms = []
  h.bookings = []
  h.entries = []
  h.audit = []
  h.types = []
  h.error = null
  h.offline = false
})

describe('InsightsPage', () => {
  it('shows money by room type from recorded payments', () => {
    h.types = [{ id: 't1', name: 'Deluxe' }]
    h.rooms = [{ id: 'r1', number: '1', status: 'vacant_clean', typeId: 't1' }]
    h.bookings = [{ id: 'b1', roomId: 'r1', arrival: '2026-12-13', departure: '2026-12-15', status: 'in_house' }]
    h.entries = [{ id: 'p1', kind: 'payment', method: 'cash', amountKobo: 2500000, bookingId: 'b1', clientAt: NOW - 3600000 }]
    view()
    expect(screen.getByText('Deluxe: ₦25,000 verified, ₦0 reported')).toBeInTheDocument()
  })

  it('says so when there is no money by room type', () => {
    view()
    expect(screen.getByText('No payments recorded in the last 30 days.')).toBeInTheDocument()
  })

  it('shows an empty state in every section for an empty hotel, without NaN', () => {
    const { container } = view()
    expect(screen.getByText('No payments recorded in the last 14 days.')).toBeInTheDocument()
    expect(screen.getByText('No completed stays recorded yet, so there is no occupancy to show.')).toBeInTheDocument()
    expect(screen.getByText(/Not enough history yet. About 14 more days/)).toBeInTheDocument()
    expect(screen.getByText('No staff actions recorded in the last 7 days.')).toBeInTheDocument()
    expect(screen.getByText('No money recorded today or on the same weekday last week.')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/NaN|Infinity/)
  })

  it('says how many days are still needed when history is short', () => {
    h.rooms = rooms(2)
    h.bookings = [{ id: 'b1', roomId: 'r0', arrival: '2026-12-09', departure: '2026-12-12', status: 'checked_out' }]
    view()
    expect(screen.getByText(/About 9 more days of recorded stays/)).toBeInTheDocument()
    expect(screen.queryByText(/averaged/)).toBeNull()
  })

  it('shows a pattern sentence with the real percentages when history is long enough', () => {
    h.rooms = rooms(2)
    // Room r0 is occupied every night except Saturdays for 5 weeks.
    const stays = []
    for (let d = new Date('2026-11-09T00:00:00Z'); d < new Date('2026-12-14T00:00:00Z'); d = new Date(d.getTime() + 86400000)) {
      if (d.getUTCDay() === 6) continue
      const a = d.toISOString().slice(0, 10)
      stays.push({ id: 'b' + a, roomId: 'r0', arrival: a, departure: new Date(d.getTime() + 86400000).toISOString().slice(0, 10), status: 'checked_out' })
    }
    // r1 is occupied on Fridays only. With 2 rooms: Friday 100 percent, Saturday 0, every other day 50.
    h.bookings = [...stays, ...[13, 20, 27].map((n) => ({ id: 'f' + n, roomId: 'r1', arrival: `2026-11-${n}`, departure: `2026-11-${n + 1}`, status: 'checked_out' }))]
    h.bookings.push({ id: 'f4', roomId: 'r1', arrival: '2026-12-04', departure: '2026-12-05', status: 'checked_out' })
    h.bookings.push({ id: 'f11', roomId: 'r1', arrival: '2026-12-11', departure: '2026-12-12', status: 'checked_out' })
    view()
    expect(screen.getByText('Fridays averaged 100 percent occupancy, the highest of the week.')).toBeInTheDocument()
    expect(screen.getByText('Saturdays averaged 0 percent occupancy, the lowest of the week.')).toBeInTheDocument()
    expect(screen.getByText('Consider whether your pricing matches this.')).toBeInTheDocument()
  })

  it('keeps verified and reported money apart on the same day', () => {
    h.rooms = rooms(1)
    const day = Date.parse('2026-12-13T10:00:00Z')
    h.entries = [
      { id: 'p1', kind: 'payment', method: 'cash', amountKobo: 500000, clientAt: day },
      { id: 'p2', kind: 'payment', method: 'transfer', amountKobo: 200000, clientAt: day },
    ]
    h.audit = [{ id: 'a1', staffId: 's1', action: 'checked_in', clientAt: day }]
    view()
    expect(screen.getByText(/13 Dec: ₦5,000 verified, ₦2,000 reported/)).toBeInTheDocument()
  })

  it('shows an error message instead of empty states when a listener failed', () => {
    h.error = 'unavailable'
    view()
    expect(screen.getByRole('alert')).toHaveTextContent(/may be incomplete/)
    expect(screen.queryByText('No payments recorded in the last 14 days.')).toBeNull()
  })

  it('adds an offline caveat and the early check-out caveat', () => {
    h.offline = true
    h.rooms = rooms(1)
    h.bookings = [{ id: 'b1', roomId: 'r0', arrival: '2026-12-09', departure: '2026-12-12', status: 'checked_out' }]
    view()
    expect(screen.getByText('Saved on this phone. This may not include the latest changes.')).toBeInTheDocument()
    expect(screen.getByText(/a guest who left early is still counted until then/)).toBeInTheDocument()
  })

  it('labels the comparison as so far today, not a trend', () => {
    h.entries = [{ id: 'p', kind: 'payment', method: 'cash', amountKobo: 100000, clientAt: Date.parse('2026-12-14T09:00:00Z') }]
    view()
    expect(screen.getByText(/Nothing was recorded on the same weekday last week/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /So far today/ })).toBeInTheDocument()
  })

  it('shows staff names once they load', async () => {
    h.audit = [{ id: 'a1', staffId: 's1', action: 'checked_in', clientAt: Date.parse('2026-12-13T10:00:00Z') }]
    view()
    expect(await screen.findByText('Actions recorded for Ada: 1')).toBeInTheDocument()
  })

  it('does not show content to reception, and the link is manager only', () => {
    h.role = 'reception'
    view()
    expect(screen.getByText(/for managers and owners/)).toBeInTheDocument()
    expect(screen.queryByText(/Money, last 14 days/)).toBeNull()
    for (const to of ['insights', 'attention']) {
      expect(MORE_LINKS.find((l) => l.to === to).roles).not.toContain('reception')
    }
  })
})
