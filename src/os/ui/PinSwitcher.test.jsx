import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const session = { status: 'locked', hotelId: 'h1', switchStaff: vi.fn(), signOut: vi.fn() }
vi.mock('../state/SessionContext', () => ({ useSession: () => session }))
vi.mock('../firebase/refs', () => ({ staffCol: () => ({}) }))
vi.mock('firebase/firestore', () => ({
  getDocs: vi.fn(async () => ({
    docs: [
      { id: 's1', data: () => ({ name: 'Ada', role: 'reception' }) },
      { id: 's2', data: () => ({ name: 'Bayo', role: 'manager' }) },
      { id: 's3', data: () => ({ name: 'Gone', role: 'reception', active: false }) },
    ],
  })),
}))

import { PinSwitcher } from './PinSwitcher'

async function enter(pin) {
  for (const d of pin) fireEvent.click(screen.getByRole('button', { name: `Digit ${d}` }))
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
  })
}

beforeEach(() => session.switchStaff.mockReset())

describe('PinSwitcher', () => {
  it('lists staff, then submits the PIN for the chosen person', async () => {
    session.switchStaff.mockResolvedValue({ ok: true })
    render(<PinSwitcher />)
    fireEvent.click(await screen.findByRole('button', { name: /Ada/ }))
    await enter('3333')
    expect(session.switchStaff).toHaveBeenCalledWith('s1', '3333')
  })

  it('shows a wrong-PIN message as text', async () => {
    session.switchStaff.mockResolvedValue({ ok: false, reason: 'wrong' })
    render(<PinSwitcher />)
    fireEvent.click(await screen.findByRole('button', { name: /Ada/ }))
    await enter('0000')
    expect(screen.getByRole('alert')).toHaveTextContent(/wrong pin/i)
  })

  it('shows a lockout message with seconds remaining', async () => {
    session.switchStaff.mockResolvedValue({ ok: false, reason: 'locked', remainingMs: 42000 })
    render(<PinSwitcher />)
    fireEvent.click(await screen.findByRole('button', { name: /Ada/ }))
    await enter('3333')
    expect(screen.getByRole('alert')).toHaveTextContent(/42 seconds/)
  })

  it('hides deactivated staff', async () => {
    render(<PinSwitcher />)
    await screen.findByRole('button', { name: /Ada/ })
    expect(screen.queryByRole('button', { name: /Gone/ })).toBeNull()
  })
})
