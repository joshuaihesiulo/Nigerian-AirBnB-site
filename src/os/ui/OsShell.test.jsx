import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({ beat: vi.fn(), offline: vi.fn(), session: null, start: vi.fn(), reset: vi.fn(), counts: { unverified: 0, conflicts: 0 } }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' }, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/metricsActions', () => ({ useOfflineMetrics: (...a) => h.offline(...a) }))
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
vi.mock('../state/useNavCounts', () => ({ useNavCounts: () => h.counts }))
vi.mock('../state/useHeartbeat', () => ({ useHeartbeat: (...a) => h.beat(...a) }))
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
  h.counts = { unverified: 0, conflicts: 0 }
})

describe('OsShell nav and heartbeat', () => {
  it('managers see Hotel Now and everyone sees More; the heartbeat runs while ready', () => {
    h.session = ready('owner')
    renderShell()
    expect(screen.getByRole('link', { name: 'Hotel Now' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'More' })).toBeInTheDocument()
    expect(h.beat).toHaveBeenCalledWith('h1', true)
    expect(h.offline).toHaveBeenCalledWith('h1', 'dev1', true)
  })

  it('reception sees More but not Hotel Now, and no heartbeat before sign-in', () => {
    h.session = ready('reception')
    renderShell()
    expect(screen.queryByRole('link', { name: 'Hotel Now' })).toBeNull()
    expect(screen.getByRole('link', { name: 'More' })).toBeInTheDocument()
    h.beat.mockClear()
    h.session = { status: 'locked', hotelId: 'h1', staff: null }
    renderShell()
    expect(h.beat).toHaveBeenLastCalledWith('h1', false)
  })
})

describe('OsShell practice mode', () => {
  it('shows the banner and stops the heartbeat while practising', () => {
    h.session = { ...ready('owner'), practice: true, realHotelId: 'h1', hotelId: 'h1__practice1', endPractice: vi.fn() }
    renderShell()
    expect(screen.getByText('Practice mode')).toBeInTheDocument()
    expect(h.beat).toHaveBeenLastCalledWith('h1', false)
  })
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

describe('OsShell nav counts and links', () => {
  it('links Payments and Search for every role, with the unverified count in the Payments name', () => {
    h.session = ready('reception')
    h.counts = { unverified: 3, conflicts: 0 }
    renderShell()
    expect(screen.getByRole('link', { name: 'Payments (3)' })).toHaveAttribute('href', '/host/os/payments')
    expect(screen.getByRole('link', { name: 'Payments (3)' })).toHaveTextContent('3')
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', '/host/os/search')
  })

  it('shows Payments without a number when none are unverified', () => {
    h.session = ready('reception')
    renderShell()
    expect(screen.getByRole('link', { name: 'Payments' })).toBeInTheDocument()
  })

  it('shows Conflicts only when there is at least one, with the count', () => {
    h.session = ready('reception')
    renderShell()
    expect(screen.queryByRole('link', { name: /Conflicts/ })).toBeNull()
    h.counts = { unverified: 0, conflicts: 2 }
    renderShell()
    expect(screen.getByRole('link', { name: 'Conflicts (2)' })).toHaveAttribute('href', '/host/os/conflicts')
  })
})
