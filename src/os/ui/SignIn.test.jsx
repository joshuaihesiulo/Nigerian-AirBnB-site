import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const session = { status: 'signedOut', signIn: vi.fn() }
vi.mock('../state/SessionContext', () => ({ useSession: () => session }))

import { SignIn } from './SignIn'

async function submit(email, pw) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: pw } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  })
}

describe('SignIn', () => {
  it('submits email and password to signIn', async () => {
    session.signIn.mockResolvedValue({ ok: true })
    render(<SignIn />)
    await submit('a@b.com', 'pw123456')
    expect(session.signIn).toHaveBeenCalledWith('a@b.com', 'pw123456')
  })

  it('shows an error message as text on failure', async () => {
    session.signIn.mockResolvedValue({ ok: false })
    render(<SignIn />)
    await submit('a@b.com', 'x')
    expect(screen.getByRole('alert')).toHaveTextContent(/could not sign in/i)
  })
})
