import { paymentStatus } from './folio'
import { addDays, eachNight, lagosToday, lagosDayStartMs, lagosDayEndMs, nightsBetween } from './dates'

// Everything here is derived from recorded bookings, ledger and audit entries.
// Nothing is estimated or predicted: a figure with too little data is null.

const MIN_OBSERVATIONS = 3
const MIN_HISTORY_DAYS = 14
const FULL_HISTORY_DAYS = 21
const FLAT_GAP_POINTS = 10
const COUNTED_STAYS = ['in_house', 'checked_out']

/** Monday = 0 ... Sunday = 6, for a 'YYYY-MM-DD' Lagos date. */
export function weekdayOf(date) {
  const [y, m, d] = date.split('-').map(Number)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}

/** Days from the earliest recorded stay to today (0 when nothing is recorded or nothing in the last 14 days). */
export function historyDays(bookings, today) {
  let first = null
  let recent = false
  const recentFrom = addDays(today, -MIN_HISTORY_DAYS)
  for (const b of bookings) {
    if (!b.arrival || !COUNTED_STAYS.includes(b.status)) continue
    if (first === null || b.arrival < first) first = b.arrival
    if ((b.departure ?? b.arrival) >= recentFrom) recent = true
  }
  // Old history with no stay in the last 14 days is stale: it shows no pattern.
  return first === null || !recent ? 0 : nightsBetween(first, today)
}

/**
 * Occupied versus available nights per weekday over the last `days` full days
 * (yesterday back), starting no earlier than the first recorded stay so that days
 * before the hotel used the OS are not counted as empty. Available nights use the
 * rooms that are sellable now (the room list keeps no history).
 */
export function occupancyByWeekday(bookings, rooms, { today, days = 28 }) {
  const sellable = rooms.filter((r) => r.status !== 'out_of_order').length
  const stays = bookings.filter((b) => b.arrival && b.departure && COUNTED_STAYS.includes(b.status))
  const first = stays.reduce((min, b) => (min === null || b.arrival < min ? b.arrival : min), null)
  const windowStart = addDays(today, -days)
  const start = first !== null && first > windowStart ? first : windowStart

  const occupiedByDay = new Map()
  for (const b of stays) {
    for (const night of eachNight(b.arrival, b.departure)) {
      if (night < start || night >= today) continue
      if (!occupiedByDay.has(night)) occupiedByDay.set(night, new Set())
      occupiedByDay.get(night).add(b.roomId)
    }
  }

  const out = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    occupiedNights: 0,
    availableNights: 0,
    percent: null,
    observedDays: 0,
  }))
  if (first !== null) {
    for (let d = start; d < today; d = addDays(d, 1)) {
      const row = out[weekdayOf(d)]
      row.observedDays += 1
      row.availableNights += sellable
      row.occupiedNights += Math.min(occupiedByDay.get(d)?.size ?? 0, sellable)
    }
  }
  for (const row of out) {
    if (row.observedDays < MIN_OBSERVATIONS) continue
    row.percent = row.availableNights > 0 ? Math.round((row.occupiedNights / row.availableNights) * 100) : 0
  }
  return out
}

/** Payments per Lagos day, oldest first. Reversed and rejected money is left out. */
export function revenueByDay(entries, { today, days = 14 }) {
  const rows = []
  const index = new Map()
  for (let i = days - 1; i >= 0; i--) {
    const row = { date: addDays(today, -i), verifiedKobo: 0, reportedKobo: 0 }
    index.set(row.date, row)
    rows.push(row)
  }
  const fromMs = lagosDayStartMs(rows[0].date)
  const toMs = lagosDayEndMs(today)
  for (const e of entries) {
    if (e.kind !== 'payment' || !(e.clientAt >= fromMs && e.clientAt < toMs)) continue
    const row = index.get(lagosToday(new Date(e.clientAt)))
    if (!row) continue
    const status = paymentStatus(e, entries)
    if (status === 'verified') row.verifiedKobo += e.amountKobo
    else if (status === 'reported' || status === 'disputed') row.reportedKobo += e.amountKobo
  }
  return rows
}

/**
 * Payments over the last `days` Lagos days grouped by the room type of the booking's current room.
 * Money with no booking, room or room type goes to one row with typeId null. Reversed and rejected
 * payments are left out. Rows with no money are not returned; biggest total first.
 */
export function revenueByRoomType(entries, bookings, rooms, roomTypes, { today, days = 30 }) {
  const fromMs = lagosDayStartMs(addDays(today, -(days - 1)))
  const toMs = lagosDayEndMs(today)
  const roomOf = new Map(bookings.map((b) => [b.id, b.roomId]))
  const typeOfRoom = new Map(rooms.map((r) => [r.id, r.typeId]))
  const nameOf = new Map(roomTypes.map((t) => [t.id, t.name]))
  const rows = new Map()
  for (const e of entries) {
    if (e.kind !== 'payment' || !(e.clientAt >= fromMs && e.clientAt < toMs)) continue
    const status = paymentStatus(e, entries)
    const verified = status === 'verified'
    if (!verified && status !== 'reported' && status !== 'disputed') continue
    const typeId = e.bookingId ? typeOfRoom.get(roomOf.get(e.bookingId)) : undefined
    const key = nameOf.has(typeId) ? typeId : null
    if (!rows.has(key)) rows.set(key, { typeId: key, name: key === null ? null : nameOf.get(key), verifiedKobo: 0, reportedKobo: 0 })
    const row = rows.get(key)
    if (verified) row.verifiedKobo += e.amountKobo
    else row.reportedKobo += e.amountKobo
  }
  return [...rows.values()].sort((a, b) => b.verifiedKobo + b.reportedKobo - (a.verifiedKobo + a.reportedKobo))
}

/** Money received today against the same weekday last week (verified plus reported). */
export function compareToSameWeekday(entries, { today }) {
  const rows = revenueByDay(entries, { today, days: 8 })
  const sum = (r) => r.verifiedKobo + r.reportedKobo
  const todayKobo = sum(rows[7])
  const lastWeekKobo = sum(rows[0])
  const changePercent = lastWeekKobo > 0 ? Math.round(((todayKobo - lastWeekKobo) / lastWeekKobo) * 100) : null
  return { todayKobo, lastWeekKobo, changePercent }
}

/** A pattern sentence is only allowed with 14+ days of history and 3+ observations per weekday. */
export function weekdayPattern(byWeekday, { historyDays: history }) {
  const anyUnknown = byWeekday.length < 7 || byWeekday.some((w) => w.percent == null)
  if (history < MIN_HISTORY_DAYS) return { kind: 'insufficient', neededDays: MIN_HISTORY_DAYS - history }
  if (anyUnknown) return { kind: 'insufficient', neededDays: Math.max(FULL_HISTORY_DAYS - history, 1) }
  let busiest = byWeekday[0]
  let quietest = byWeekday[0]
  for (const w of byWeekday) {
    if (w.percent > busiest.percent) busiest = w
    if (w.percent < quietest.percent) quietest = w
  }
  // A tie for busiest or quietest means no single weekday stands out: never pick one silently.
  const tied = (p) => byWeekday.filter((w) => w.percent === p).length > 1
  if (tied(busiest.percent) || tied(quietest.percent)) return { kind: 'flat' }
  if (busiest.percent - quietest.percent < FLAT_GAP_POINTS) return { kind: 'flat' }
  return {
    kind: 'pattern',
    busiest: busiest.weekday,
    quietest: quietest.weekday,
    busiestPercent: busiest.percent,
    quietestPercent: quietest.percent,
  }
}

/** Audit actions per staff member over the last `days` Lagos days, most active first. */
export function staffActivity(auditEntries, { today, days = 7, staffNames = {} }) {
  const fromMs = lagosDayStartMs(addDays(today, -(days - 1)))
  const toMs = lagosDayEndMs(today)
  const byStaff = new Map()
  for (const e of auditEntries) {
    if (!e.staffId || !(e.clientAt >= fromMs && e.clientAt < toMs)) continue
    if (!byStaff.has(e.staffId)) {
      byStaff.set(e.staffId, { staffId: e.staffId, staffName: staffNames[e.staffId] ?? e.staffId, actions: 0, byAction: {} })
    }
    const row = byStaff.get(e.staffId)
    row.actions += 1
    row.byAction[e.action] = (row.byAction[e.action] || 0) + 1
  }
  return [...byStaff.values()].sort((a, b) => b.actions - a.actions || a.staffName.localeCompare(b.staffName))
}
