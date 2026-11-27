import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({ session: null }))

vi.mock('../state/SessionContext', () => ({
  SessionProvider: ({ children }) => <>{children}</>,
  useSession: () => h.session,
}))
vi.mock('./SignIn', () => ({ SignIn: () => <p>SIGN_IN</p> }))
vi.mock('./PinSwitcher', () => ({ PinSwitcher: () => <p>PIN_SWITCHER</p> }))
vi.mock('./RevokedScreen', () => ({ RevokedScreen: () => <p>REVOKED</p> }))

import { OsShell } from './OsShell'

const renderShell = () =>
  render(
    <MemoryRouter initialEntries={['/host/os/board']}>
      <Routes>
        <Route path="/host/os" element={<OsShell />}>
          <Route path="board" element={<p>BOARD_CHILD</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )

const ready = (role) => ({
  status: 'ready',
  hotelId: 'h1',
  staff: { id: 's1', name: 'Ada', role },
  lock: vi.fn(),
})

beforeEach(() => {
  h.session = null
})

describe('OsShell session gate', () => {
  it('shows loading text while the session loads', () => {
    h.session = { status: 'loading' }
    renderShell()
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(screen.queryByText('BOARD_CHILD')).toBeNull()
  })

  it.each([
    ['signedOut', 'SIGN_IN'],
    ['locked', 'PIN_SWITCHER'],
    ['revoked', 'REVOKED'],
  ])('status %s shows %s', (status, text) => {
    h.session = { status, staff: null }
    renderShell()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.queryByText('BOARD_CHILD')).toBeNull()
  })

  it('ready without staff shows the PIN switcher', () => {
    h.session = { ...ready('reception'), staff: null }
    renderShell()
    expect(screen.getByText('PIN_SWITCHER')).toBeInTheDocument()
  })

  it('ready shows the sync bar, nav and the child route; reception has no Setup link', () => {
    h.session = ready('reception')
    renderShell()
    expect(screen.getByRole('status')).toHaveTextContent('Saved on this phone')
    expect(screen.getByRole('link', { name: 'Board' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Setup' })).toBeNull()
    expect(screen.getByText('BOARD_CHILD')).toBeInTheDocument()
  })

  it('a manager sees Setup, and Lock calls lock', () => {
    h.session = ready('manager')
    renderShell()
    expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/host/os/setup')
    fireEvent.click(screen.getByRole('button', { name: 'Lock' }))
    expect(h.session.lock).toHaveBeenCalledTimes(1)
  })
})
