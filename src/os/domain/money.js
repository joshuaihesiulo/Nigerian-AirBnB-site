export function nairaToKobo(n) {
  if (typeof n !== 'number' || Number.isNaN(n) || n < 0) {
    throw new Error('Invalid naira amount')
  }
  // Round half up; nudge to defeat float representation error (e.g. 0.005).
  return Math.floor(n * 100 + 0.5 + 1e-9)
}

export function formatNaira(kobo) {
  const whole = Math.floor(kobo / 100)
  const frac = kobo % 100
  const w = whole.toLocaleString('en-US')
  return frac === 0 ? `₦${w}` : `₦${w}.${String(frac).padStart(2, '0')}`
}

export function sumKobo(list) {
  return list.reduce((a, b) => a + b, 0)
}
