// Ledger entries are append-only. Kinds: charge, discount, payment, reversal, verification.

function reversedIds(entries) {
  return new Set(entries.filter((e) => e.kind === 'reversal').map((e) => e.targetId))
}

export function paymentStatus(payment, entries) {
  if (reversedIds(entries).has(payment.id)) return 'reversed'
  const results = new Set(
    entries.filter((e) => e.kind === 'verification' && e.targetId === payment.id).map((e) => e.result),
  )
  if (results.has('verified') && results.has('rejected')) return 'disputed'
  if (results.has('rejected')) return 'rejected'
  if (results.has('verified')) return 'verified'
  return payment.method === 'cash' ? 'verified' : 'reported'
}

export function canReverse(entry, entries) {
  if (entry.kind === 'reversal' || entry.kind === 'verification') return false
  return !reversedIds(entries).has(entry.id)
}

export function folioSummary(entries) {
  const reversed = reversedIds(entries)
  const s = { chargesKobo: 0, discountsKobo: 0, verifiedKobo: 0, reportedKobo: 0, rejectedKobo: 0 }
  const lines = []
  for (const e of [...entries].sort((a, b) => a.clientAt - b.clientAt)) {
    if (e.kind === 'verification') continue
    const isReversed = reversed.has(e.id)
    if (e.kind === 'payment') {
      const status = paymentStatus(e, entries)
      lines.push({ ...e, status, reversed: isReversed })
      if (status === 'verified') s.verifiedKobo += e.amountKobo
      else if (status === 'reported' || status === 'disputed') s.reportedKobo += e.amountKobo
      else if (status === 'rejected') s.rejectedKobo += e.amountKobo
      continue
    }
    lines.push({ ...e, reversed: isReversed })
    if (isReversed) continue
    if (e.kind === 'charge') s.chargesKobo += e.amountKobo
    else if (e.kind === 'discount') s.discountsKobo += e.amountKobo
  }
  return {
    ...s,
    balanceKobo: s.chargesKobo - s.discountsKobo - s.verifiedKobo - s.reportedKobo,
    lines,
  }
}
