import { normalisePhone } from './guest'
import { ACTIVE_STATUSES } from './stay'

/** Lower-case and strip accents, so "JOSÉ" and "jose" are the same. */
export const foldText = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

const digitsOf = (s) => String(s ?? '').replace(/\D/g, '')

// The phone as national digits ("8031234567"), whatever way it was typed or stored.
function nationalDigits(raw) {
  const p = normalisePhone(raw)
  return p ? p.slice(3) : digitsOf(raw).replace(/^(234|0)/, '')
}

const MIN_PARTIAL_DIGITS = 4

/**
 * Search the bookings already on this device by ref, guest name, phone or room number.
 * Pure and offline: it never reads from the network. Active stays come first, then newest
 * arrival. A blank query matches nothing.
 */
export function searchBookings(bookings, rooms, query) {
  const q = foldText(query)
  if (!q) return []
  const qDigits = digitsOf(query)
  const qPhone = normalisePhone(query)
  const qNational = qPhone ? qPhone.slice(3) : qDigits.replace(/^(234|0)/, '')
  const roomNumber = new Map(rooms.map((r) => [r.id, foldText(r.number)]))

  const hits = bookings.filter((b) => {
    if (foldText(b.ref).includes(q)) return true
    if (foldText(b.guestName).includes(q)) return true
    if (roomNumber.get(b.roomId) === q) return true
    if (qNational.length >= MIN_PARTIAL_DIGITS && qDigits.length >= MIN_PARTIAL_DIGITS) {
      const stored = nationalDigits(b.guestPhone)
      if (stored && stored.includes(qNational)) return true
    }
    return false
  })

  const rank = (b) => (ACTIVE_STATUSES.includes(b.status) ? 0 : 1)
  return hits.sort(
    (a, b) => rank(a) - rank(b) || String(b.arrival).localeCompare(String(a.arrival)) || String(a.id).localeCompare(String(b.id)),
  )
}
