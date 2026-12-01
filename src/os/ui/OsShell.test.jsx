import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({ session: null, start: vi.fn(), reset: vi.fn() }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../state/useSyncStatus', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    startSyncWatch: (...args) => h.start(...args),
    resetSyncSession: (...args) => h.reset(...args),
  }
})

vi.mock('../state/SessionContext', () => ({
  SessionProvider: ({ children }) => <>{children}</>,
  useSession: () => h.session,
}))
vi.mock('./SignIn', () => ({ SignIn: () => <p>SIGN_IN</p> }))
vi.mock('./PinSwitcher', () => ({ PinSwitcher: () => <p>PIN_SWITCHER</p> }))
vi.mock('./RevokedScreen', () => ({ RevokedScreen: () => <p>REVOKED</p> }))
vi.mock('./PersistNotice', () => ({ PersistNotice: () => <p>PERSIST_NOTICE</p> }))

import { OsShell } from './OsShell'

const tree = () => (
  <MemoryRouter initialEntries={['/host/os/board']}>
    <Routes>
      <Route path="/host/os" element={<OsShell />}>
        <Route path="board" element={<p>BOARD_CHILD</p>} />
      </Route>
    </Routes>
  </MemoryRouter>
)
const renderShell = () => render(tree())

const ready = (role) => ({
  status: 'ready',
  hotelId: 'h1',
  staff: { id: 's1', name: 'Ada', role },
  lock: vi.fn(),
})

beforeEach(() => {
  h.session = null
  h.start.mockClear()
  h.reset.mockClear()
})

describe('OsShell session gate', () => {
  it('shows loading text while the session loads', () => {
    h.session = { status: 'loading' }
    renderShell()
    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(screen.queryByText('PERSIST_NOTICE')).toBeNull()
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
    // No protected content: no child route, nav, sync bar, staff name or Lock.
    expect(screen.queryByText('BOARD_CHILD')).toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Board' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Setup' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Today' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'New booking' })).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Lock' })).toBeNull()
    expect(screen.queryByText('PERSIST_NOTICE')).toBeNull()
  })

  it.each(['signedOut', 'revoked', 'locked'])('status %s hides protected content even with a hotel and staff', (status) => {
    h.session = { ...ready('owner'), status }
    renderShell()
    expect(screen.queryByText('BOARD_CHILD')).toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByText('Signed in as Ada')).toBeNull()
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
    expect(screen.getByRole('link', { name: 'Today' })).toHaveAttribute('href', '/host/os/today')
    expect(screen.getByRole('link', { name: 'New booking' })).toHaveAttribute('href', '/host/os/reserve')
    expect(screen.queryByRole('link', { name: 'Setup' })).toBeNull()
    expect(screen.getByText('BOARD_CHILD')).toBeInTheDocument()
    // The storage notice mounts only in the signed-in, unlocked shell.
    expect(screen.getByText('PERSIST_NOTICE')).toBeInTheDocument()
  })

  it('a manager sees Setup, and Lock calls lock', () => {
    h.session = ready('manager')
    renderShell()
    expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/host/os/setup')
    fireEvent.click(screen.getByRole('button', { name: 'Lock' }))
    expect(h.session.lock).toHaveBeenCalledTimes(1)
  })
})

describe('OsShell sync session', () => {
  it('starts the sync watch once when the session is ready', () => {
    h.session = ready('reception')
    const { rerender } = renderShell()
    expect(h.start).toHaveBeenCalledTimes(1)
    expect(h.start).toHaveBeenCalledWith({ name: 'db' })
    h.session = { ...h.session, status: 'locked', staff: null }
    rerender(tree())
    // Locking keeps the same device session: no reset, no second watch.
    expect(h.start).toHaveBeenCalledTimes(1)
    expect(h.reset).not.toHaveBeenCalled()
  })

  it.each(['signedOut', 'revoked'])('resets the sync session on %s', (status) => {
    h.session = ready('reception')
    const { rerender } = renderShell()
    h.session = { status, hotelId: null, staff: null }
    rerender(tree())
    expect(h.reset).toHaveBeenCalledTimes(1)
  })

  it('resets and restarts the sync session when the hotel changes', () => {
    h.session = ready('reception')
    const { rerender } = renderShell()
    h.session = { ...ready('reception'), hotelId: 'h2' }
    rerender(tree())
    expect(h.reset).toHaveBeenCalledTimes(1)
    expect(h.start).toHaveBeenCalledTimes(2)
  })
})

describe('OsShell printing', () => {
  it('hides the sync bar and nav when printing so a receipt prints alone', () => {
    h.session = ready('reception')
    renderShell()
    const header = screen.getByRole('navigation').closest('header')
    expect(header).toHaveClass('print:hidden')
    expect(screen.getByText('BOARD_CHILD').closest('header')).toBeNull()
  })
})
