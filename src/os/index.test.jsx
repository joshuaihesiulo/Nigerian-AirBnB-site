import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

vi.mock('./state/SessionContext', () => ({
  SessionProvider: ({ children }) => <>{children}</>,
  useSession: () => ({ status: 'ready', hotelId: 'h1', staff: { id: 's', name: 'Bo', role: 'owner' }, lock: () => {} }),
}))
vi.mock('./ui/RoomBoard', () => ({ RoomBoard: () => <p>BOARD</p> }))
vi.mock('./ui/SetupRooms', () => ({ SetupRooms: () => <p>SETUP</p> }))
vi.mock('./ui/stay/StayPage', () => ({ StayPage: () => <p>STAY_PAGE</p> }))
vi.mock('./state/useNavCounts', () => ({ useNavCounts: () => ({ unverified: 0, conflicts: 0 }) }))
vi.mock('./ui/UnverifiedQueue', () => ({ UnverifiedQueue: () => <p>PAYMENTS_PAGE</p> }))
vi.mock('./ui/Search', () => ({ Search: () => <p>SEARCH_PAGE</p> }))
vi.mock('./ui/ConflictInbox', () => ({ ConflictInbox: () => <p>CONFLICTS_PAGE</p> }))
vi.mock('./ui/HotelNow', () => ({ HotelNow: () => <p>NOW_PAGE</p> }))
vi.mock('./ui/MorePage', () => ({ MorePage: () => <p>MORE_PAGE</p> }))
vi.mock('./state/metricsActions', () => ({ useOfflineMetrics: () => {} }))
vi.mock('./ui/PilotPage', () => ({ PilotPage: () => <p>PILOT_PAGE</p> }))
vi.mock('./state/useHeartbeat', () => ({ useHeartbeat: () => {} }))
vi.mock('./ui/SignIn', () => ({ SignIn: () => null }))
vi.mock('./ui/PinSwitcher', () => ({ PinSwitcher: () => null }))
vi.mock('./ui/RevokedScreen', () => ({ RevokedScreen: () => null }))

import OsApp from './index'

const at = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/host/os/*" element={<OsApp />} />
      </Routes>
    </MemoryRouter>,
  )

describe('OS routes', () => {
  it('defaults to the board', () => {
    at('/host/os')
    expect(screen.getByText('BOARD')).toBeInTheDocument()
  })

  it('serves now and more', () => {
    at('/host/os/now')
    expect(screen.getByText('NOW_PAGE')).toBeInTheDocument()
  })

  it('serves more', () => {
    at('/host/os/more')
    expect(screen.getByText('MORE_PAGE')).toBeInTheDocument()
  })

  it('serves setup', () => {
    at('/host/os/setup')
    expect(screen.getByText('SETUP')).toBeInTheDocument()
  })

  it('serves the stay page for a booking', () => {
    at('/host/os/stay/b1')
    expect(screen.getByText('STAY_PAGE')).toBeInTheDocument()
  })

  it.each([
    ['payments', 'PAYMENTS_PAGE'],
    ['search', 'SEARCH_PAGE'],
    ['conflicts', 'CONFLICTS_PAGE'],
    ['pilot', 'PILOT_PAGE'],
  ])('serves %s', (path, text) => {
    at(`/host/os/${path}`)
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})
