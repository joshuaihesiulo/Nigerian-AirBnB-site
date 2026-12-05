import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ metrics: { docs: [], loading: false, error: null }, args: null, papers: { paperChecks: {}, loading: false } }))

vi.mock('../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada Obi', role: 'reception' } }),
}))
vi.mock('../state/useChecklist', () => ({ usePaperChecks: () => h.papers }))
vi.mock('../state/metricsActions', () => ({
  useMetrics: (...a) => ((h.args = a), h.metrics),
}))

import { PilotPage } from './PilotPage'

beforeEach(() => {
  h.metrics = { docs: [], loading: false, error: null }
  h.args = null
  h.papers = { paperChecks: {}, loading: false }
})

describe('PilotPage', () => {
  it('always says the numbers are for the whole hotel', () => {
    render(<PilotPage />)
    expect(screen.getByText('Numbers for the whole hotel, never for one person.')).toBeInTheDocument()
  })

  it('shows an empty state with no data and no NaN', () => {
    const { container } = render(<PilotPage />)
    expect(screen.getByText(/No numbers yet/)).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/NaN|Infinity/)
  })

  it('reads the last 14 days', () => {
    render(<PilotPage />)
    expect(h.args[0]).toBe('h1')
    expect(h.args[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('shows the summary values as plain text and no staff names', () => {
    h.metrics = {
      docs: [
        { day: '2026-12-01', deviceId: 'a', checkIns: 4, checkInMsTotal: 480000, offlineMs: 180000, offlineSpells: 2, hotelNowOpens: 6 },
        { day: '2026-12-02', deviceId: 'a', hotelNowOpens: 2 },
      ],
      loading: false,
      error: null,
    }
    const { container } = render(<PilotPage />)
    expect(screen.getByText('Check-ins recorded: 4')).toBeInTheDocument()
    expect(screen.getByText('Average check-in: 120 seconds')).toBeInTheDocument()
    expect(screen.getByText('Time without a connection: 3 minutes in 2 spells')).toBeInTheDocument()
    expect(screen.getByText('Hotel Now opened about 4 times a day')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/Ada|Obi/)
  })

  it('says there is no average yet when nothing was checked in', () => {
    h.metrics = { docs: [{ day: '2026-12-01', deviceId: 'a', hotelNowOpens: 1 }], loading: false, error: null }
    render(<PilotPage />)
    expect(screen.getByText('Average check-in: not enough data yet')).toBeInTheDocument()
  })

  it('shows the stays-entered percentage from paper checks, even with no metric days (I-5)', () => {
    const day = new Date().toISOString().slice(0, 10)
    h.papers = { paperChecks: { [day]: { day, paperGuests: 10, systemGuests: 9 } }, loading: false }
    render(<PilotPage />)
    expect(screen.getByText('Stays entered in the system: 90% (9 of 10 on paper)')).toBeInTheDocument()
  })

  it('says there are no paper checks yet when none exist (I-5)', () => {
    const { container } = render(<PilotPage />)
    expect(screen.getByText('Stays entered in the system: no paper checks yet')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/NaN|Infinity/)
  })
})
