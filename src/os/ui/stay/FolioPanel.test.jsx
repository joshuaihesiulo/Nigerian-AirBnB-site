import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const h = vi.hoisted(() => ({
  postCharge: vi.fn(),
  postDiscount: vi.fn(),
  recordPayment: vi.fn(),
  verifyPayment: vi.fn(),
  reverseEntry: vi.fn(),
  check: vi.fn(),
}))

vi.mock('../../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../../firebase/refs', () => ({ staffCol: (hotelId) => ({ path: `hotels/${hotelId}/staff` }) }))
vi.mock('firebase/firestore', () => ({
  getDocs: vi.fn(async () => ({
    docs: [
      { id: 'rec', data: () => ({ name: 'Ada', role: 'reception' }) },
      { id: 'mgr', data: () => ({ name: 'Bola', role: 'manager' }) },
    ],
  })),
}))
vi.mock('../../state/SessionContext', () => ({
  useSession: () => ({ hotelId: 'h1', staff: { id: 'rec', name: 'Ada', role: 'reception' } }),
}))
vi.mock('../../state/pinCheck', () => ({ checkStaffPin: (...a) => h.check(...a) }))
vi.mock('../../state/folioActions', () => ({
  postCharge: (...a) => h.postCharge(...a),
  postDiscount: (...a) => h.postDiscount(...a),
  recordPayment: (...a) => h.recordPayment(...a),
  verifyPayment: (...a) => h.verifyPayment(...a),
  reverseEntry: (...a) => h.reverseEntry(...a),
}))

import { FolioPanel } from './FolioPanel'

const ctx = { hotelId: 'h1', staffId: 'rec', deviceId: 'dev1' }
const booking = { id: 'b1', ref: 'FD-0001', status: 'in_house' }
const settings = {
  ...DEFAULT_SETTINGS,
  discountPinThresholdKobo: 500000,
  paymentAccounts: [{ id: 'gt', label: 'GTBank 0123', kind: 'bank' }],
}

const night = { id: 'c1', kind: 'charge', bookingId: 'b1', amountKobo: 3000000, label: 'Room night', chargeType: 'room_night', night: '2026-12-01', clientAt: 1 }
const drinks = { id: 'c2', kind: 'charge', bookingId: 'b1', amountKobo: 200000, label: 'Drinks', chargeType: 'extra', clientAt: 2 }
const transfer = { id: 'p1', kind: 'payment', bookingId: 'b1', amountKobo: 2000000, method: 'transfer', accountId: 'gt', reference: 'TRF1', clientAt: 3 }

const pending = () => ({ id: 'x', committed: new Promise(() => {}) })

function setup(entries, props = {}) {
  const onQueued = vi.fn()
  render(
    <FolioPanel ctx={ctx} booking={booking} entries={entries} settings={settings} onQueued={onQueued} {...props} />,
  )
  return { onQueued }
}

beforeEach(() => {
  for (const k of ['postCharge', 'postDiscount', 'recordPayment', 'verifyPayment', 'reverseEntry']) {
    h[k].mockReset()
    h[k].mockImplementation(async () => pending())
  }
  h.check.mockReset()
})

describe('FolioPanel lines and totals', () => {
  it('shows a reported transfer as text and the amount that is not yet verified', () => {
    setup([night, transfer])
    expect(screen.getByText('Reported')).toBeInTheDocument()
    expect(screen.getByText('Not yet verified: ₦20,000')).toBeInTheDocument()
    expect(screen.getByTestId('folio-balance')).toHaveTextContent('₦10,000')
  })

  it('does not show the not-yet-verified line when every payment is verified', () => {
    const cash = { id: 'p2', kind: 'payment', amountKobo: 1000000, method: 'cash', clientAt: 4 }
    setup([night, cash])
    expect(screen.queryByText(/Not yet verified/)).toBeNull()
    expect(screen.getByText('Verified')).toBeInTheDocument()
  })

  it('lists lines in time order with their amounts', () => {
    setup([drinks, night])
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Room night')
    expect(items[0]).toHaveTextContent('₦30,000')
    expect(items[1]).toHaveTextContent('Drinks')
  })

  it('strikes through a reversed line and labels it Reversed, with no Reverse button on it', () => {
    const reversal = { id: 'r1', kind: 'reversal', bookingId: 'b1', amountKobo: 200000, label: 'Drinks', targetId: 'c2', reason: 'Wrong room', clientAt: 5 }
    setup([night, drinks, reversal])
    const line = screen.getByTestId('line-c2')
    expect(within(line).getByText('Reversed')).toBeInTheDocument()
    expect(line.querySelector('.line-through')).not.toBeNull()
    expect(within(line).queryByRole('button', { name: /^Reverse/ })).toBeNull()
    const reversalLine = screen.getByTestId('line-r1')
    expect(reversalLine).toHaveTextContent('Wrong room')
    expect(within(reversalLine).queryByRole('button', { name: /^Reverse/ })).toBeNull()
    expect(screen.getByTestId('folio-balance')).toHaveTextContent('₦30,000')
  })

  it.each([
    ['rejected', [{ id: 'v1', kind: 'verification', targetId: 'p1', result: 'rejected', clientAt: 4 }], 'Rejected'],
    ['verified', [{ id: 'v1', kind: 'verification', targetId: 'p1', result: 'verified', clientAt: 4 }], 'Verified'],
    [
      'disputed',
      [
        { id: 'v1', kind: 'verification', targetId: 'p1', result: 'verified', clientAt: 4 },
        { id: 'v2', kind: 'verification', targetId: 'p1', result: 'rejected', clientAt: 5 },
      ],
      'Disputed',
    ],
  ])('shows %s payment status as text', (_n, verifications, text) => {
    setup([night, transfer, ...verifications])
    expect(within(screen.getByTestId('line-p1')).getByText(text)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Mark verified/ })).toBeNull()
  })

  it('shows a credit instead of a negative balance when the guest overpaid', () => {
    const cash = { id: 'p2', kind: 'payment', amountKobo: 3500000, method: 'cash', clientAt: 4 }
    setup([night, cash])
    expect(screen.getByTestId('folio-balance')).toHaveTextContent('Credit')
    expect(screen.getByTestId('folio-balance')).toHaveTextContent('₦5,000')
  })
})

describe('FolioPanel verify', () => {
  it('Mark verified calls verifyPayment with result verified and the chosen evidence', async () => {
    const { onQueued } = setup([night, transfer])
    fireEvent.click(screen.getByRole('button', { name: /^Mark verified/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('radio', { name: 'Bank alert' })).toBeChecked()
    fireEvent.click(within(dialog).getByRole('radio', { name: 'POS slip' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm verified' }))
    await waitFor(() => expect(h.verifyPayment).toHaveBeenCalledTimes(1))
    expect(h.verifyPayment).toHaveBeenCalledWith(ctx, 'p1', 'b1', { result: 'verified', evidence: 'pos_slip', note: '' })
    await waitFor(() => expect(onQueued).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Mark rejected calls verifyPayment with result rejected', async () => {
    setup([night, transfer])
    fireEvent.click(screen.getByRole('button', { name: /^Mark rejected/ }))
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'No alert' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rejected' }))
    await waitFor(() => expect(h.verifyPayment).toHaveBeenCalled())
    expect(h.verifyPayment).toHaveBeenCalledWith(ctx, 'p1', 'b1', { result: 'rejected', evidence: 'bank_alert', note: 'No alert' })
  })

  it('does not offer verify buttons on cash payments', () => {
    setup([night, { id: 'p2', kind: 'payment', amountKobo: 1000000, method: 'cash', clientAt: 4 }])
    expect(screen.queryByRole('button', { name: /^Mark verified/ })).toBeNull()
  })
})

describe('FolioPanel reverse', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: /^Reverse Drinks/ }))

  it('requires a reason before it reverses', async () => {
    setup([night, drinks])
    open()
    const dialog = screen.getByRole('dialog')
    const submit = within(dialog).getByRole('button', { name: 'Reverse entry' })
    expect(submit).toBeDisabled()
    expect(within(dialog).getByText('Enter a reason to continue.')).toBeInTheDocument()
    fireEvent.click(submit)
    expect(h.reverseEntry).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Wrong room' } })
    expect(submit).toBeEnabled()
    fireEvent.click(submit)
    await waitFor(() => expect(h.reverseEntry).toHaveBeenCalledTimes(1))
    expect(h.reverseEntry).toHaveBeenCalledWith(ctx, expect.objectContaining({ id: 'c2' }), 'Wrong room', [night, drinks])
  })

  it('double-clicking Reverse entry calls reverseEntry once', async () => {
    setup([night, drinks])
    open()
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Wrong room' } })
    const submit = screen.getByRole('button', { name: 'Reverse entry' })
    fireEvent.click(submit)
    fireEvent.click(submit)
    fireEvent.click(submit)
    await waitFor(() => expect(h.reverseEntry).toHaveBeenCalledTimes(1))
  })

  it('shows a message when the action refuses', async () => {
    h.reverseEntry.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'cannotReverse' }))
    setup([night, drinks])
    open()
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Wrong room' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reverse entry' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This entry was already reversed or cannot be reversed.')
  })
})

describe('FolioPanel charges', () => {
  it('posts a preset charge with its label and kobo amount', async () => {
    setup([night])
    fireEvent.click(screen.getByRole('button', { name: 'Add charge' }))
    const dialog = screen.getByRole('dialog')
    for (const name of ['Drinks', 'Laundry', 'Late checkout', 'Damage', 'Other']) {
      expect(within(dialog).getByRole('radio', { name })).toBeInTheDocument()
    }
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Laundry' }))
    fireEvent.change(within(dialog).getByLabelText('Amount (₦)'), { target: { value: '2,500' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Post charge' }))
    await waitFor(() => expect(h.postCharge).toHaveBeenCalledTimes(1))
    expect(h.postCharge).toHaveBeenCalledWith(ctx, 'b1', { label: 'Laundry', amountKobo: 250000 })
  })

  it('Other asks for a label first', async () => {
    setup([night])
    fireEvent.click(screen.getByRole('button', { name: 'Add charge' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }))
    fireEvent.change(screen.getByLabelText('Amount (₦)'), { target: { value: '1000' } })
    expect(screen.getByRole('button', { name: 'Post charge' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('What is it for?'), { target: { value: 'Extra towel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Post charge' }))
    await waitFor(() => expect(h.postCharge).toHaveBeenCalledWith(ctx, 'b1', { label: 'Extra towel', amountKobo: 100000 }))
  })

  it('rejects a bad charge amount with a message and posts nothing', () => {
    setup([night])
    fireEvent.click(screen.getByRole('button', { name: 'Add charge' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Drinks' }))
    fireEvent.change(screen.getByLabelText('Amount (₦)'), { target: { value: '1.234' } })
    expect(screen.getByText('Enter a valid amount, for example 5000 or 5000.50.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Post charge' })).toBeDisabled()
  })
})

describe('FolioPanel discounts', () => {
  const openDiscount = (amount) => {
    fireEvent.click(screen.getByRole('button', { name: 'Discount' }))
    fireEvent.change(screen.getByLabelText('Amount (₦)'), { target: { value: amount } })
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Loyal guest' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply discount' }))
  }

  it('a discount at or under the threshold posts without a manager', async () => {
    setup([night])
    openDiscount('5000')
    await waitFor(() => expect(h.postDiscount).toHaveBeenCalledTimes(1))
    expect(h.postDiscount).toHaveBeenCalledWith(ctx, 'b1', { amountKobo: 500000, reason: 'Loyal guest', approvedBy: null })
    expect(screen.queryByLabelText('Manager PIN')).toBeNull()
  })

  it('a discount above the threshold asks for a manager PIN and a wrong PIN does not post', async () => {
    h.check.mockResolvedValue({ ok: false, reason: 'wrong' })
    setup([night])
    openDiscount('5000.01')
    expect(h.postDiscount).not.toHaveBeenCalled()
    const pin = await screen.findByLabelText('Manager PIN')
    await screen.findByRole('option', { name: /Bola/ })
    fireEvent.change(pin, { target: { value: '9999' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong PIN. Try again.')
    expect(h.postDiscount).not.toHaveBeenCalled()
  })

  it('a correct manager PIN posts the discount with approvedBy', async () => {
    h.check.mockResolvedValue({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
    setup([night])
    openDiscount('6000')
    const pin = await screen.findByLabelText('Manager PIN')
    await screen.findByRole('option', { name: /Bola/ })
    fireEvent.change(pin, { target: { value: '1234' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(h.postDiscount).toHaveBeenCalledTimes(1))
    expect(h.postDiscount).toHaveBeenCalledWith(ctx, 'b1', { amountKobo: 600000, reason: 'Loyal guest', approvedBy: 'mgr' })
  })

  it('when the approved discount fails to post, the error shows on the discount form (I-4)', async () => {
    h.check.mockResolvedValue({ ok: true, staff: { id: 'mgr', name: 'Bola', role: 'manager' } })
    h.postDiscount.mockRejectedValue(Object.assign(new Error('x'), { code: 'reasonRequired' }))
    setup([night])
    openDiscount('6000')
    const pin = await screen.findByLabelText('Manager PIN')
    await screen.findByRole('option', { name: /Bola/ })
    fireEvent.change(pin, { target: { value: '1234' } })
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(h.postDiscount).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByLabelText('Manager PIN')).toBeNull())
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply discount' })).toBeInTheDocument()
  })

  it('needs a reason', () => {
    setup([night])
    fireEvent.click(screen.getByRole('button', { name: 'Discount' }))
    fireEvent.change(screen.getByLabelText('Amount (₦)'), { target: { value: '1000' } })
    expect(screen.getByRole('button', { name: 'Apply discount' })).toBeDisabled()
  })
})

describe('FolioPanel payment', () => {
  it('Record payment opens the payment form with the balance filled in', () => {
    setup([night])
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Record payment for FD-0001')
    expect(screen.getByLabelText('Amount (₦)')).toHaveValue('30000')
  })

  it('opens the payment form straight away when initialPay is set', () => {
    setup([night], { initialPay: true })
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Record payment for FD-0001')
  })

  it('hides every posting button on a cancelled booking', () => {
    setup([], { booking: { ...booking, status: 'cancelled' } })
    expect(screen.queryByRole('button', { name: 'Record payment' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add charge' })).toBeNull()
  })
})
