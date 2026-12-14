import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'

const h = vi.hoisted(() => ({
  session: null,
  staff: [],
  addStaff: vi.fn(),
  resetStaffPin: vi.fn(),
  setStaffActive: vi.fn(),
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useStaff', () => ({ useStaff: () => ({ staff: h.staff, loading: false }) }))
vi.mock('../state/staffActions', () => ({
  addStaff: (...a) => h.addStaff(...a),
  resetStaffPin: (...a) => h.resetStaffPin(...a),
  setStaffActive: (...a) => h.setStaffActive(...a),
}))

import { StaffPage } from './StaffPage'

const done = () => ({ id: 'x', committed: Promise.resolve() })
const fail = (code) => Object.assign(new Error(code), { code })

beforeEach(() => {
  h.addStaff.mockReset().mockImplementation(async () => done())
  h.resetStaffPin.mockReset().mockImplementation(async () => done())
  h.setStaffActive.mockReset().mockImplementation(async () => done())
  h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'own', name: 'Ola', role: 'owner' } }
  h.staff = [
    { id: 'own', name: 'Ola', role: 'owner' },
    { id: 'r1', name: 'Ada', role: 'reception' },
    { id: 'g1', name: 'Gone', role: 'reception', active: false },
  ]
})

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('StaffPage access', () => {
  it('reception staff cannot see the page content', () => {
    h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'r1', name: 'Ada', role: 'reception' } }
    render(<StaffPage />)
    expect(screen.getByText('Only a manager or owner can manage staff.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.queryByText('Ola')).toBeNull()
  })
  it('a manager on a non-owner device is told to use the owner device, with no forms', () => {
    h.session = { hotelId: 'h1', deviceRole: 'reception', staff: { id: 'm', name: 'Mo', role: 'manager' } }
    render(<StaffPage />)
    expect(screen.getByText(/use the owner device/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.queryByRole('button', { name: /add staff/i })).toBeNull()
  })
})

describe('StaffPage', () => {
  it('lists staff with the role and status as text', () => {
    render(<StaffPage />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[1]).getByText(/Ada/)).toBeInTheDocument()
    expect(within(items[1]).getByText(/Receptionist/)).toBeInTheDocument()
    expect(within(items[1]).getByText(/Active/)).toBeInTheDocument()
    expect(within(items[2]).getByText(/Deactivated/)).toBeInTheDocument()
  })

  it('adds a staff member, clears the PIN box and says it is saved on this phone', async () => {
    render(<StaffPage />)
    fill('Name', ' Bola ')
    fill('Role', 'manager')
    fill('PIN (4 to 6 digits)', '2580')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add staff' })))
    expect(h.addStaff).toHaveBeenCalledWith('h1', { name: ' Bola ', role: 'manager', pin: '2580' }, expect.objectContaining({ staffId: 'own', deviceId: 'dev1' }))
    expect(screen.getByLabelText('PIN (4 to 6 digits)')).toHaveValue('')
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })

  it('refuses a weak PIN on screen without writing', async () => {
    render(<StaffPage />)
    fill('Name', 'Bola')
    fill('PIN (4 to 6 digits)', '1234')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add staff' })))
    expect(h.addStaff).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/straight run/i)
  })

  it('warns about a duplicate name but still allows it', async () => {
    render(<StaffPage />)
    fill('Name', 'ada')
    expect(screen.getByText(/already a staff member called/i)).toBeInTheDocument()
    fill('PIN (4 to 6 digits)', '2580')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add staff' })))
    expect(h.addStaff).toHaveBeenCalledTimes(1)
  })

  it('a double click on Add staff writes once', async () => {
    let release
    h.addStaff.mockImplementation(() => new Promise((r) => { release = () => r(done()) }))
    render(<StaffPage />)
    fill('Name', 'Bola')
    fill('PIN (4 to 6 digits)', '2580')
    const btn = screen.getByRole('button', { name: 'Add staff' })
    await act(async () => { fireEvent.click(btn); fireEvent.click(btn) })
    await act(async () => release())
    expect(h.addStaff).toHaveBeenCalledTimes(1)
  })

  it('resets a PIN for one person', async () => {
    render(<StaffPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset PIN for Ada' }))
    fill('New PIN for Ada', '9081')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save new PIN' })))
    expect(h.resetStaffPin).toHaveBeenCalledWith('h1', 'r1', '9081', expect.objectContaining({ staffId: 'own' }))
    expect(screen.queryByLabelText('New PIN for Ada')).toBeNull()
  })

  it('deactivates and reactivates with the live staff list', async () => {
    render(<StaffPage />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deactivate Ada' })))
    expect(h.setStaffActive).toHaveBeenCalledWith('h1', 'r1', false, expect.objectContaining({ staffList: h.staff }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reactivate Gone' })))
    expect(h.setStaffActive).toHaveBeenLastCalledWith('h1', 'g1', true, expect.anything())
  })

  it('shows the last-owner refusal as text', async () => {
    h.setStaffActive.mockRejectedValue(fail('lastOwner'))
    h.staff = [...h.staff, { id: 'zed', name: 'Zed', role: 'owner' }]
    render(<StaffPage />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deactivate Zed' })))
    expect(screen.getByRole('alert')).toHaveTextContent(/last active owner/i)
  })
})

describe('StaffPage owner rules and practice mode', () => {
  it('is blocked in practice mode with a clear message and no forms', () => {
    h.session = { ...h.session, practice: true }
    render(<StaffPage />)
    expect(screen.getByText(/not available in practice mode/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.queryByText('Ada')).toBeNull()
  })
  it('passes the acting role to the actions', async () => {
    render(<StaffPage />)
    fill('Name', 'Bola')
    fill('PIN (4 to 6 digits)', '2580')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add staff' })))
    expect(h.addStaff.mock.calls[0][2]).toMatchObject({ role: 'owner' })
  })
  it('a manager cannot choose the owner role, and owner rows cannot be changed', () => {
    h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'm1', name: 'Mo', role: 'manager' } }
    render(<StaffPage />)
    const role = screen.getByLabelText('Role')
    expect([...role.options].map((o) => o.value)).toEqual(['reception', 'manager'])
    expect(screen.getByRole('button', { name: 'Reset PIN for Ola' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Deactivate Ola' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reset PIN for Ada' })).toBeEnabled()
    expect(screen.getByText(/only an owner can change an owner/i)).toBeInTheDocument()
  })
  it('an owner can choose the owner role', () => {
    render(<StaffPage />)
    expect([...screen.getByLabelText('Role').options].map((o) => o.value)).toEqual(['reception', 'manager', 'owner'])
  })
  it('you cannot deactivate yourself', () => {
    render(<StaffPage />)
    expect(screen.getByRole('button', { name: 'Deactivate Ola' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Deactivate Ada' })).toBeEnabled()
  })
  it('shows the refusal from the action as text', async () => {
    h.addStaff.mockRejectedValue(fail('ownerOnly'))
    render(<StaffPage />)
    fill('Name', 'Bola')
    fill('PIN (4 to 6 digits)', '2580')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add staff' })))
    expect(screen.getByRole('alert')).toHaveTextContent(/only an owner/i)
  })
})
