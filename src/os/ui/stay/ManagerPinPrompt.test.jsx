import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  staff: [],
  check: vi.fn(),
  session: { hotelId: 'h1', realHotelId: 'h1' },
  getDocs: vi.fn(),
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../firebase/refs', () => ({ staffCol: (hotelId) => ({ path: `hotels/${hotelId}/staff` }) }))
vi.mock('firebase/firestore', () => ({
  getDocs: (...a) => h.getDocs(...a),
}))
vi.mock('../../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../../state/pinCheck', () => ({ checkStaffPin: (...a) => h.check(...a) }))

import { act } from '@testing-library/react'
import { ManagerPinPrompt } from './ManagerPinPrompt'

const STAFF = [
  { id: 'rec', name: 'Ada', role: 'reception' },
  { id: 'mgr', name: 'Bola', role: 'manager' },
  { id: 'own', name: 'Chidi', role: 'owner' },
  { id: 'fnd', name: 'Dayo', role: 'founder' },
]

function setup() {
  const onApproved = vi.fn()
  const onClose = vi.fn()
  const view = render(<ManagerPinPrompt onApproved={onApproved} onClose={onClose} returnFocus={() => {}} />)
  return { onApproved, onClose, view }
}

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const approve = () => fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
const enterPin = (pin) => fireEvent.change(screen.getByLabelText('Manager PIN'), { target: { value: pin } })

beforeEach(() => {
  h.staff = STAFF
  h.check.mockReset()
  h.session = { hotelId: 'h1', realHotelId: 'h1' }
  h.getDocs.mockReset()
  h.getDocs.mockImplementation(async () => ({ docs: h.staff.map((s) => ({ id: s.id, data: () => s })) }))
})

describe('ManagerPinPrompt', () => {
  it('lists only manager, owner and founder staff', async () => {
    setup()
    await screen.findByRole('option', { name: /Bola/ })
    expect(screen.getByRole('option', { name: /Chidi/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Dayo/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Ada/ })).toBeNull()
  })

  it('a correct PIN approves with the manager id', async () => {
    h.check.mockResolvedValue({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
    const { onApproved } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('1234')
    approve()
    await waitFor(() => expect(onApproved).toHaveBeenCalledWith('mgr'))
    expect(h.check).toHaveBeenCalledWith('h1', 'mgr', '1234')
  })

  it('a wrong PIN says so and approves nothing', async () => {
    h.check.mockResolvedValue({ ok: false, reason: 'wrong' })
    const { onApproved } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('0000')
    approve()
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong PIN. Try again.')
    expect(onApproved).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Manager PIN')).toHaveValue('')
  })

  it('shows the lockout message when the device counter has locked', async () => {
    h.check.mockResolvedValue({ ok: false, reason: 'locked', remainingMs: 42000 })
    const { onApproved } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('1234')
    approve()
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many wrong PINs. Wait 42 seconds')
    expect(onApproved).not.toHaveBeenCalled()
  })

  it('checks the PIN only once when Approve is tapped twice', async () => {
    h.check.mockImplementation(() => new Promise(() => {}))
    setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('1234')
    const button = screen.getByRole('button', { name: 'Approve' })
    fireEvent.click(button)
    fireEvent.click(button)
    expect(h.check).toHaveBeenCalledTimes(1)
  })

  it('says so when nobody can approve', async () => {
    h.staff = [STAFF[0]]
    setup()
    expect(await screen.findByText('No manager, owner or founder was found to approve this.')).toBeInTheDocument()
  })

  it('Approve stays disabled until a PIN of at least 4 digits is typed', async () => {
    setup()
    await screen.findByRole('option', { name: /Bola/ })
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
    enterPin('123')
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
    enterPin('1234')
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
  })

  it('a correct PIN that resolves after unmount approves nothing (I-4)', async () => {
    const d = deferred()
    h.check.mockImplementation(() => d.promise)
    const { onApproved, view } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('1234')
    approve()
    view.unmount()
    await act(async () => {
      d.resolve({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
      await d.promise
    })
    expect(onApproved).not.toHaveBeenCalled()
  })

  it('Cancel is disabled while the PIN is being checked (I-4)', async () => {
    h.check.mockImplementation(() => new Promise(() => {}))
    const { onClose } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('1234')
    approve()
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    expect(cancel).toBeDisabled()
    fireEvent.click(cancel)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a correct PIN of a staff member without a manager role approves nothing (I-4)', async () => {
    h.check.mockResolvedValue({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'reception' } })
    const { onApproved } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    enterPin('1234')
    approve()
    expect(await screen.findByRole('alert')).toHaveTextContent('Only a manager, owner or founder can approve this.')
    expect(onApproved).not.toHaveBeenCalled()
  })

  it('in practice, lists and checks the real hotel managers (I-3)', async () => {
    h.session = { hotelId: 'h1__practice1', realHotelId: 'h1' }
    h.check.mockResolvedValue({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
    const { onApproved } = setup()
    await screen.findByRole('option', { name: /Bola/ })
    expect(h.getDocs).toHaveBeenCalledWith({ path: 'hotels/h1/staff' })
    enterPin('1234')
    approve()
    await waitFor(() => expect(onApproved).toHaveBeenCalledWith('mgr'))
    expect(h.check).toHaveBeenCalledWith('h1', 'mgr', '1234')
  })
})
