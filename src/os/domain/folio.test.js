import { describe, it, expect } from 'vitest'
import { paymentStatus, folioSummary, canReverse } from './folio'

let n = 0
const e = (kind, amountKobo, extra = {}) => {
  n += 1
  return { id: `e${n}`, kind, amountKobo, method: null, targetId: null, result: null, clientAt: n, ...extra }
}

function base() {
  n = 0
  const c1 = e('charge', 2500000)
  const c2 = e('charge', 2500000)
  const d = e('discount', 500000)
  const cash = e('payment', 2000000, { method: 'cash' })
  const tr = e('payment', 1000000, { method: 'transfer' })
  return { c1, c2, d, cash, tr, list: [c1, c2, d, cash, tr] }
}

describe('folio', () => {
  it('summarises with a reported transfer', () => {
    const { list, tr } = base()
    const s = folioSummary(list)
    expect(s.chargesKobo).toBe(5000000)
    expect(s.discountsKobo).toBe(500000)
    expect(s.verifiedKobo).toBe(2000000)
    expect(s.reportedKobo).toBe(1000000)
    expect(s.balanceKobo).toBe(1500000)
    expect(s.lines.find((l) => l.id === tr.id).status).toBe('reported')
  })
  it('a rejected verification restores the balance', () => {
    const { list, tr } = base()
    const s = folioSummary([...list, e('verification', 0, { targetId: tr.id, result: 'rejected' })])
    expect(s.rejectedKobo).toBe(1000000)
    expect(s.reportedKobo).toBe(0)
    expect(s.balanceKobo).toBe(2500000)
  })
  it('a verified verification makes the transfer verified', () => {
    const { list, tr } = base()
    expect(paymentStatus(tr, [...list, e('verification', 0, { targetId: tr.id, result: 'verified' })])).toBe('verified')
  })
  it('a reversal removes a payment from the totals', () => {
    const { list, cash } = base()
    const all = [...list, e('reversal', 0, { targetId: cash.id })]
    expect(paymentStatus(cash, all)).toBe('reversed')
    const s = folioSummary(all)
    expect(s.verifiedKobo).toBe(0)
    expect(s.balanceKobo).toBe(3500000)
    expect(s.lines.find((l) => l.id === cash.id).status).toBe('reversed')
  })
  it('a reversed charge is excluded and flagged', () => {
    const { list, c1 } = base()
    const s = folioSummary([...list, e('reversal', 0, { targetId: c1.id })])
    expect(s.chargesKobo).toBe(2500000)
    expect(s.lines.find((l) => l.id === c1.id).reversed).toBe(true)
  })
  it('conflicting verifications are disputed', () => {
    const { list, tr } = base()
    const all = [
      ...list,
      e('verification', 0, { targetId: tr.id, result: 'verified' }),
      e('verification', 0, { targetId: tr.id, result: 'rejected' }),
    ]
    expect(paymentStatus(tr, all)).toBe('disputed')
  })
  it('canReverse', () => {
    const { list, c1 } = base()
    const rev = e('reversal', 0, { targetId: c1.id })
    const all = [...list, rev]
    expect(canReverse(rev, all)).toBe(false)
    expect(canReverse(c1, all)).toBe(false)
    expect(canReverse(list[1], all)).toBe(true)
    expect(canReverse(e('verification', 0, { targetId: 'x', result: 'verified' }), all)).toBe(false)
  })
})
