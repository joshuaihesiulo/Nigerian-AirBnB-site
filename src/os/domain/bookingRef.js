export function nextBookingRef(prefix, counter) {
  return { ref: `${prefix}-${String(counter).padStart(4, '0')}`, counter: counter + 1 }
}

export function reconcileCounter(prefix, refs, stored) {
  const head = `${prefix}-`
  let next = Math.max(stored, 1)
  for (const r of refs) {
    if (!r.startsWith(head)) continue
    const tail = r.slice(head.length)
    if (/^[0-9]+$/.test(tail)) next = Math.max(next, Number(tail) + 1)
  }
  return next
}
