import { describe, it, expect } from 'vitest'
import { buildReceiptText, receiptLines, whatsappUrl } from './receiptText'

const booking = {
  id: 'b1', ref: 'FD-0001', guestName: 'Ada Obi', guestPhone: '2348031234567', roomId: '101',
  arrival: '2026-12-01', departure: '2026-12-03', status: 'checked_out',
}
const accounts = [{ id: 'gt', label: 'GTBank 0123', kind: 'bank' }]
const entries = [
  { id: 'c1', kind: 'charge', amountKobo: 3000000, label: 'Room night', chargeType: 'room_night', night: '2026-12-01', clientAt: 1 },
  { id: 'c2', kind: 'charge', amountKobo: 200000, label: 'Drinks', chargeType: 'extra', clientAt: 2 },
  { id: 'c3', kind: 'charge', amountKobo: 777700, label: 'Minibar', chargeType: 'extra', clientAt: 3 },
  { id: 'r1', kind: 'reversal', amountKobo: 777700, label: 'Minibar', targetId: 'c3', reason: 'Wrong room', clientAt: 4 },
  { id: 'd1', kind: 'discount', amountKobo: 50000, label: 'Discount', reason: 'Loyal', clientAt: 5 },
  { id: 'p1', kind: 'payment', amountKobo: 1000000, method: 'cash', clientAt: 6 },
  { id: 'p2', kind: 'payment', amountKobo: 1500000, method: 'transfer', accountId: 'gt', reference: 'TRF9', clientAt: 7 },
]

describe('receipt text', () => {
  const text = buildReceiptText({ hotelName: 'Lagos Plaza', booking, roomNumber: '101', entries, accounts })

  it('has the hotel, ref, guest, room and dates', () => {
    expect(text).toContain('Lagos Plaza')
    expect(text).toContain('FD-0001')
    expect(text).toContain('Ada Obi')
    expect(text).toContain('101')
    expect(text).toContain('2026-12-01')
    expect(text).toContain('2026-12-03')
  })

  it('lists live lines with formatNaira amounts and payment status as text', () => {
    expect(text).toContain('Room night · 2026-12-01: ₦30,000')
    expect(text).toContain('Drinks: ₦2,000')
    expect(text).toContain('Cash: ₦10,000 (Verified)')
    expect(text).toContain('Bank transfer · GTBank 0123 · TRF9: ₦15,000 (Reported)')
  })

  it('leaves out reversed lines and the reversal entries', () => {
    expect(text).not.toContain('Minibar')
    expect(text).not.toContain('Wrong room')
    expect(text).not.toContain('₦7,777')
  })

  it('ends with the totals, the unverified amount and the balance', () => {
    expect(text).toContain('Charges: ₦32,000')
    expect(text).toContain('Discounts: −₦500')
    expect(text).toContain('Not yet verified: ₦15,000')
    expect(text).toContain('Balance: ₦6,500')
  })

  it('receiptLines drops reversed lines and reversals', () => {
    expect(receiptLines(entries).map((l) => l.id)).toEqual(['c1', 'c2', 'd1', 'p1', 'p2'])
  })
})

describe('whatsappUrl', () => {
  it('encodes the text for the guest phone', () => {
    const url = whatsappUrl('2348031234567', 'Receipt FD-0001\nBalance: ₦0')
    expect(url).toBe(`https://wa.me/2348031234567?text=${encodeURIComponent('Receipt FD-0001\nBalance: ₦0')}`)
  })

  it('works without a phone (the user picks the chat)', () => {
    expect(whatsappUrl(null, 'Hi')).toBe('https://wa.me/?text=Hi')
  })
})
