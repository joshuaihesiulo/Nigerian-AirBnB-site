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

export function parseNairaInput(text) {
  const s = String(text ?? '').replace(/[,\s]/g, '')
  if (s === '') return { ok: false, error: 'empty' }
  const neg = s.startsWith('-')
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(neg ? s.slice(1) : s)
  if (!m) return { ok: false, error: 'invalid' }
  if (neg) return { ok: false, error: 'negative' }
  return { ok: true, kobo: Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0) }
}

// Naira text for an input box: "15000", or "15000.50" when there are kobo (no separators).
export function koboToNairaText(kobo) {
  return kobo % 100 === 0 ? String(kobo / 100) : (kobo / 100).toFixed(2)
}
