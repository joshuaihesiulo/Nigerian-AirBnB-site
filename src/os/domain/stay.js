export const BOOKING_STATUSES = ['reserved', 'in_house', 'checked_out', 'cancelled', 'no_show']
export const ACTIVE_STATUSES = ['reserved', 'in_house']

const TRANSITIONS = {
  reserved: ['in_house', 'cancelled', 'no_show'],
  in_house: ['checked_out'],
  checked_out: [],
  cancelled: [],
  no_show: [],
}

export function canBookingTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to)
}

const isActive = (b) => ACTIVE_STATUSES.includes(b.status)

const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0)

// Half-open ranges [arrival, departure): back-to-back stays do not overlap.
export function overlaps(a, b) {
  return a.arrival < b.departure && b.arrival < a.departure
}

export function isRoomFree(bookings, roomId, arrival, departure, ignoreId) {
  const range = { arrival, departure }
  return !bookings.some(
    (b) => isActive(b) && b.roomId === roomId && b.id !== ignoreId && overlaps(b, range),
  )
}

export function findConflicts(bookings) {
  const active = bookings
    .filter(isActive)
    .sort((x, y) => cmp(x.roomId, y.roomId) || cmp(x.arrival, y.arrival) || cmp(x.id, y.id))
  const out = []
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      if (active[j].roomId !== active[i].roomId) break
      if (overlaps(active[i], active[j])) out.push({ roomId: active[i].roomId, a: active[i], b: active[j] })
    }
  }
  return out
}

export function bookingsForDay(bookings, day) {
  return {
    arrivals: bookings.filter((b) => b.status === 'reserved' && b.arrival === day),
    inHouse: bookings.filter((b) => b.status === 'in_house'),
    departures: bookings.filter((b) => b.status === 'in_house' && b.departure === day),
  }
}
