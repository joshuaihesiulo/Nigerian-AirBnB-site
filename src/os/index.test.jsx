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

  it('serves setup', () => {
    at('/host/os/setup')
    expect(screen.getByText('SETUP')).toBeInTheDocument()
  })

  it('serves the stay page for a booking', () => {
    at('/host/os/stay/b1')
    expect(screen.getByText('STAY_PAGE')).toBeInTheDocument()
  })
})
