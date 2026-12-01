export function normalisePhone(raw) {
  if (typeof raw !== 'string') return null
  const digits = raw.replace(/\D/g, '')
  let national = null
  if (digits.length === 13 && digits.startsWith('234')) national = digits.slice(3)
  else if (digits.length === 11 && digits.startsWith('0')) national = digits.slice(1)
  else if (digits.length === 10) national = digits
  if (!national || !/^[789]\d{9}$/.test(national)) return null
  return `234${national}`
}

export function guestIdFromPhone(raw) {
  const p = normalisePhone(raw)
  return p ? `p${p}` : null
}

export function missingFields(registrationFields, values) {
  return registrationFields
    .filter((f) => f.required && String(values?.[f.key] ?? '').trim() === '')
    .map((f) => f.key)
}
