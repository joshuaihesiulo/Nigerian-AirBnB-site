import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { Receipt } from './Receipt'

const booking = {
  id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', guestPhone: '2348031234567', roomId: '101',
  arrival: '2026-12-01', departure: '2026-12-03', status: 'checked_out',
}
const entries = [
  { id: 'c1', kind: 'charge', amountKobo: 3000000, label: 'Room night', chargeType: 'room_night', night: '2026-12-01', clientAt: 1 },
  { id: 'c3', kind: 'charge', amountKobo: 777700, label: 'Minibar', chargeType: 'extra', clientAt: 3 },
  { id: 'r1', kind: 'reversal', amountKobo: 777700, label: 'Minibar', targetId: 'c3', reason: 'Wrong room', clientAt: 4 },
  { id: 'p2', kind: 'payment', amountKobo: 1500000, method: 'transfer', accountId: 'gt', reference: 'TRF9', clientAt: 7 },
]
const accounts = [{ id: 'gt', label: 'GTBank 0123', kind: 'bank' }]

function setup(props = {}) {
  const onClose = vi.fn()
  render(
    <Receipt hotelName="Lagos Plaza" booking={booking} roomNumber="101" entries={entries} accounts={accounts} onClose={onClose} {...props} />,
  )
  return { onClose }
}

afterEach(() => vi.restoreAllMocks())

describe('Receipt', () => {
  it('shows the hotel, ref, guest, room, dates, live lines, payment status and balance', () => {
    setup()
    const receipt = screen.getByRole('article', { name: 'Receipt FD-0001' })
    expect(within(receipt).getByText('Lagos Plaza')).toBeInTheDocument()
    expect(receipt).toHaveTextContent('Ada Obi')
    expect(receipt).toHaveTextContent('Room: 101')
    expect(receipt).toHaveTextContent('2026-12-01 to 2026-12-03')
    expect(receipt).toHaveTextContent('Room night · 2026-12-01')
    expect(receipt).toHaveTextContent('Bank transfer · GTBank 0123 · TRF9')
    expect(within(receipt).getByText('Reported')).toBeInTheDocument()
    expect(screen.getByTestId('receipt-balance')).toHaveTextContent('Balance')
    expect(screen.getByTestId('receipt-balance')).toHaveTextContent('₦15,000')
  })

  it('leaves out reversed lines', () => {
    setup()
    expect(screen.queryByText(/Minibar/)).toBeNull()
    expect(screen.queryByText(/Wrong room/)).toBeNull()
  })

  it('Share on WhatsApp opens wa.me with the guest phone and the plain-text receipt', () => {
    setup()
    const link = screen.getByRole('link', { name: 'Share on WhatsApp' })
    const url = new URL(link.getAttribute('href'))
    expect(url.origin + url.pathname).toBe('https://wa.me/2348031234567')
    const text = url.searchParams.get('text')
    expect(text).toContain('FD-0001')
    expect(text).toContain('Balance: ₦15,000')
    expect(text).not.toContain('Minibar')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('Print calls window.print', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Print' }))
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('hides its buttons when printing and the back button closes', () => {
    const { onClose } = setup()
    expect(screen.getByRole('button', { name: 'Print' }).parentElement).toHaveClass('print:hidden')
    fireEvent.click(screen.getByRole('button', { name: 'Back to stay' }))
    expect(onClose).toHaveBeenCalled()
  })
})
