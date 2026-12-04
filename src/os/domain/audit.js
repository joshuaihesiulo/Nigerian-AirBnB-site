import { lagosDayStartMs, lagosDayEndMs } from './dates'

/** Build an audit entry body (no stamp). Undefined fields are dropped. */
export function auditEntry(action, { entity, entityId, bookingId, roomId, reason, summary } = {}) {
  const out = { action, entity, entityId, bookingId, roomId, reason, summary }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out
}

/** Filter by booking, room, Lagos day (on clientAt) and staff; newest first. */
export function filterAudit(entries, { bookingId, roomId, day, staffId } = {}) {
  const from = day ? lagosDayStartMs(day) : null
  const to = day ? lagosDayEndMs(day) : null
  return entries
    .filter((e) => {
      if (bookingId && e.bookingId !== bookingId) return false
      if (roomId && e.roomId !== roomId) return false
      if (staffId && e.staffId !== staffId) return false
      if (day && !(e.clientAt >= from && e.clientAt < to)) return false
      return true
    })
    .sort((a, b) => (b.clientAt || 0) - (a.clientAt || 0))
}
