import { paymentStatus } from './folio'
import { findConflicts } from './stay'
import { lagosDayEndMs } from './dates'

// What needs a person's attention right now, derived only from recorded data.
// Each item carries `sinceMs` (when it started, or null if unknown) for ordering.

const HOUR = 3600000
const PAYMENT_HIGH_AFTER_MS = 24 * HOUR
const DIRTY_AFTER_MS = 4 * HOUR
const DISCOUNT_WINDOW_MS = 24 * HOUR
const SHIFT_WINDOW_MS = 7 * 24 * HOUR

const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null)

// Oldest first; an unknown start time sorts last (never Infinity - Infinity).
function compareSince(x, y) {
  if (x == null && y == null) return 0
  if (x == null) return 1
  if (y == null) return -1
  return x - y
}

export function attentionItems({ rooms = [], bookings = [], entries = [], auditEntries = [], shifts = [], now, today }) {
  const items = []
  const refOf = (id) => bookings.find((b) => b.id === id)?.ref ?? id

  for (const e of entries) {
    if (e.kind !== 'payment') continue
    const status = paymentStatus(e, entries)
    if (status !== 'reported' && status !== 'disputed') continue
    const age = now - e.clientAt
    items.push({
      id: `payment:${e.id}`,
      group: 'financial',
      severity: age > PAYMENT_HIGH_AFTER_MS ? 'high' : 'normal',
      titleKey: status === 'disputed' ? 'attention.paymentDisputed' : 'attention.paymentUnverified',
      params: { amountKobo: e.amountKobo, method: e.method, bookingId: e.bookingId ?? null, ageHours: Math.max(0, Math.floor(age / HOUR)) },
      link: 'payments',
      sinceMs: e.clientAt,
    })
  }

  for (const c of findConflicts(bookings)) {
    items.push({
      id: `conflict:${c.a.id}:${c.b.id}`,
      group: 'reservation',
      severity: 'high',
      titleKey: 'attention.conflict',
      params: { roomId: c.roomId, refA: c.a.ref ?? c.a.id, refB: c.b.ref ?? c.b.id },
      link: 'conflicts',
      sinceMs: null,
    })
  }

  // Overstay: still in house although the departure date has passed (a checked-out stay never counts).
  for (const b of bookings) {
    if (b.status !== 'in_house' || !b.departure || b.departure >= today) continue
    items.push({
      id: `overstay:${b.id}`,
      group: 'reservation',
      severity: 'high',
      titleKey: 'attention.overstay',
      params: { ref: b.ref ?? b.id, roomId: b.roomId, departure: b.departure },
      link: `stay/${b.id}`,
      sinceMs: lagosDayEndMs(b.departure),
    })
  }

  for (const r of rooms) {
    const since = toMs(r.updatedAt)
    if (r.status === 'out_of_order') {
      items.push({
        id: `ooo:${r.id}`,
        group: 'maintenance',
        severity: 'normal',
        titleKey: 'attention.outOfOrder',
        params: { number: r.number },
        link: 'board',
        sinceMs: since,
      })
    } else if (r.status === 'dirty' && since != null && now - since > DIRTY_AFTER_MS) {
      items.push({
        id: `dirty:${r.id}`,
        group: 'housekeeping',
        severity: 'normal',
        titleKey: 'attention.dirtyRoom',
        params: { number: r.number, hours: Math.floor((now - since) / HOUR) },
        link: 'board',
        sinceMs: since,
      })
    }
  }

  // A discount whose ledger entry was reversed is no longer a discount (audit entityId is the ledger id).
  const reversed = new Set(entries.filter((e) => e.kind === 'reversal').map((e) => e.targetId))
  for (const a of auditEntries) {
    if (a.action !== 'discount_posted' || !(a.clientAt >= now - DISCOUNT_WINDOW_MS)) continue
    if (a.entityId && reversed.has(a.entityId)) continue
    items.push({
      id: `discount:${a.id}`,
      group: 'staff',
      severity: 'normal',
      titleKey: 'attention.discount',
      params: { ref: a.bookingId ? refOf(a.bookingId) : null, amountKobo: Number.isInteger(a.summary?.amountKobo) ? a.summary.amountKobo : null },
      link: a.bookingId ? `stay/${a.bookingId}` : 'audit',
      sinceMs: a.clientAt,
    })
  }

  // A closed till shift whose counted cash differs from what was expected (last 7 days).
  for (const s of shifts) {
    if (s.status !== 'closed' || !Number.isInteger(s.countedCashKobo) || !Number.isInteger(s.expectedCashKobo)) continue
    const diff = s.countedCashKobo - s.expectedCashKobo
    if (diff === 0 || !(s.closedAt >= now - SHIFT_WINDOW_MS)) continue
    items.push({
      id: `shift:${s.id}`,
      group: 'financial',
      severity: diff < 0 ? 'high' : 'normal',
      titleKey: diff < 0 ? 'attention.shiftShort' : 'attention.shiftOver',
      params: { amountKobo: Math.abs(diff) },
      link: 'shift',
      sinceMs: s.closedAt,
    })
  }

  // High first, then oldest first; unknown start times last.
  return items.sort(
    (x, y) =>
      (x.severity === 'high' ? 0 : 1) - (y.severity === 'high' ? 0 : 1) ||
      compareSince(x.sinceMs, y.sinceMs) ||
      (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
  )
}
