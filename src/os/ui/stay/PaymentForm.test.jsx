import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({ recordPayment: vi.fn() }))

vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/folioActions', () => ({ recordPayment: (...a) => h.recordPayment(...a) }))

import { PaymentForm } from './PaymentForm'

const ctx = { hotelId: 'h1', staffId: 'rec', deviceId: 'dev1' }
const settings = {
  ...DEFAULT_SETTINGS,
  paymentAccounts: [
    { id: 'gt', label: 'GTBank 0123', kind: 'bank' },
    { id: 'pos1', label: 'Front desk POS', kind: 'pos' },
  ],
}

function setup(props = {}) {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(
    <PaymentForm
      ctx={ctx}
      booking={{ id: 'b1', ref: 'FD-0001' }}
      balanceKobo={4500000}
      settings={settings}
      onSaved={onSaved}
      onClose={onClose}
      returnFocus={() => {}}
      {...props}
    />,
  )
  return { onSaved, onClose }
}

const amount = (v) => fireEvent.change(screen.getByLabelText('Amount (₦)'), { target: { value: v } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save payment' }))
const method = (name) => fireEvent.click(screen.getByRole('radio', { name }))

beforeEach(() => {
  h.recordPayment.mockReset()
  h.recordPayment.mockImplementation(async () => ({ id: 'p1', committed: new Promise(() => {}) }))
})

describe('PaymentForm', () => {
  it('defaults to cash with the balance as the amount and says who receives it', () => {
    setup()
    expect(screen.getByRole('radio', { name: 'Cash' })).toBeChecked()
    expect(screen.getByLabelText('Amount (₦)')).toHaveValue('45000')
    expect(screen.getByText('Counts as received by Ada')).toBeInTheDocument()
    expect(screen.queryByLabelText('Account')).toBeNull()
  })

  it('records cash in kobo and hands the result to onSaved', async () => {
    const { onSaved } = setup()
    amount('12,500.50')
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(h.recordPayment).toHaveBeenCalledWith(ctx, 'b1', {
      method: 'cash', amountKobo: 1250050, accountId: null, reference: '', note: '',
    })
    expect(onSaved.mock.calls[0][0].id).toBe('p1')
  })

  it('a transfer lists only bank accounts and sends the chosen account and reference', async () => {
    const { onSaved } = setup()
    method('Bank transfer')
    const select = screen.getByLabelText('Account')
    expect(screen.getByRole('option', { name: 'GTBank 0123' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Front desk POS' })).toBeNull()
    fireEvent.change(select, { target: { value: 'gt' } })
    fireEvent.change(screen.getByLabelText('Reference or last 4 digits'), { target: { value: 'TRF778' } })
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(h.recordPayment).toHaveBeenCalledWith(ctx, 'b1', {
      method: 'transfer', amountKobo: 4500000, accountId: 'gt', reference: 'TRF778', note: '',
    })
  })

  it('POS lists only POS accounts', () => {
    setup()
    method('POS')
    expect(screen.getByRole('option', { name: 'Front desk POS' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'GTBank 0123' })).toBeNull()
  })

  it('blocks a transfer when no bank account is set up and says why', () => {
    setup({ settings: { ...settings, paymentAccounts: [] } })
    method('Bank transfer')
    expect(screen.getByText('No account is set up for this method. A manager adds accounts in Settings.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save payment' })).toBeDisabled()
  })

  it.each([
    ['', 'Enter an amount.'],
    ['-5', 'The amount cannot be negative.'],
    ['abc', 'Enter a valid amount, for example 5000 or 5000.50.'],
    ['1.234', 'Enter a valid amount, for example 5000 or 5000.50.'],
    ['0', 'Enter an amount above 0.'],
  ])('rejects the amount %j with a message and never records', (text, message) => {
    setup()
    amount(text)
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save payment' })).toBeDisabled()
    save()
    expect(h.recordPayment).not.toHaveBeenCalled()
  })

  it('double-clicking Save payment calls recordPayment once', async () => {
    setup()
    const button = screen.getByRole('button', { name: 'Save payment' })
    fireEvent.click(button)
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(h.recordPayment).toHaveBeenCalledTimes(1))
  })

  it('shows an error and allows a retry when the action throws', async () => {
    h.recordPayment.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'badAmount' }))
    const { onSaved } = setup()
    save()
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter an amount above 0.')
    expect(onSaved).not.toHaveBeenCalled()
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(h.recordPayment).toHaveBeenCalledTimes(2)
  })
})
