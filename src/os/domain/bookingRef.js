export function nextBookingRef(prefix, counter) {
  return { ref: `${prefix}-${String(counter).padStart(4, '0')}`, counter: counter + 1 }
}
