import { paymentStatus } from './folio'
import { findConflicts, bookingsForDay } from './stay'
import { lagosDayStartMs, lagosDayEndMs } from './dates'

const METHODS = ['cash', 'transfer', 'pos', 'other']
const inWindow = (t, fromMs, toMs) => t >= fromMs && t < toMs
const methodKey = (m) => (METHODS.includes(m) ? m : 'other')
const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null)

export function dailyMoney(entries, { fromMs, toMs: endMs }) {
  const byMethod = Object.fromEntries(METHODS.map((m) => [m, { verifiedKobo: 0, reportedKobo: 0 }]))
  let verifiedKobo = 0
  let reportedKobo = 0
  let rejectedKobo = 0
  for (const e of entries) {
    if (e.kind !== 'payment' || !inWindow(e.clientAt, fromMs, endMs)) continue
    const status = paymentStatus(e, entries)
    const m = byMethod[methodKey(e.method)]
    if (status === 'verified') {
      m.verifiedKobo += e.amountKobo
      verifiedKobo += e.amountKobo
    } else if (status === 'reported' || status === 'disputed') {
      m.reportedKobo += e.amountKobo
      reportedKobo += e.amountKobo
    } else if (status === 'rejected') {
      rejectedKobo += e.amountKobo
    }
  }
  return { byMethod, verifiedKobo, reportedKobo, rejectedKobo }
}

export function shiftTotals(entries, { deviceId, fromMs, toMs: endMs }) {
  const byMethod = Object.fromEntries(METHODS.map((m) => [m, { receivedKobo: 0 }]))
  const reversals = new Map(entries.filter((e) => e.kind === 'reversal').map((e) => [e.targetId, e]))
  let cashReceivedKobo = 0
  let cashReversedKobo = 0
  const unverifiedIds = []
  for (const e of entries) {
    if (e.kind !== 'payment' || e.deviceId !== deviceId) continue
    const key = methodKey(e.method)
    if (inWindow(e.clientAt, fromMs, endMs)) {
      byMethod[key].receivedKobo += e.amountKobo
      if (key === 'cash') cashReceivedKobo += e.amountKobo
      const status = paymentStatus(e, entries)
      if (status === 'reported' || status === 'disputed') unverifiedIds.push(e.id)
    }
    const r = reversals.get(e.id)
    if (key === 'cash' && r && inWindow(r.clientAt, fromMs, endMs)) cashReversedKobo += e.amountKobo
  }
  return { byMethod, cashReceivedKobo, cashReversedKobo, unverifiedIds }
}

export function expectedCashKobo(openingCashKobo, totals) {
  return openingCashKobo + totals.cashReceivedKobo - totals.cashReversedKobo
}

export function hotelNow({ rooms, bookings, entries, devices, now, today }) {
  const roomsByStatus = {}
  for (const r of rooms) roomsByStatus[r.status] = (roomsByStatus[r.status] || 0) + 1
  const sellable = rooms.filter((r) => r.status !== 'out_of_order').length
  const occupied = roomsByStatus.occupied || 0
  const percent = sellable > 0 ? Math.round((occupied / sellable) * 100) : 0

  const dirtyRooms = rooms
    .filter((r) => r.status === 'dirty')
    .map((r) => ({ id: r.id, number: r.number, sinceMs: toMs(r.updatedAt) }))

  const money = dailyMoney(entries, { fromMs: lagosDayStartMs(today), toMs: lagosDayEndMs(today) })

  const unverifiedPayments = entries.filter((e) => {
    if (e.kind !== 'payment') return false
    const s = paymentStatus(e, entries)
    return s === 'reported' || s === 'disputed'
  })
  const oldest = unverifiedPayments.reduce((min, e) => Math.min(min, e.clientAt), Infinity)

  const list = devices
    .map((d) => ({
      id: d.id,
      label: d.label,
      lastSeenMs: d.lastSeenMs ?? null,
      ageMs: d.lastSeenMs == null ? null : now - d.lastSeenMs,
    }))
    .sort((a, b) => (b.lastSeenMs ?? -1) - (a.lastSeenMs ?? -1))
  const heard = list.filter((d) => d.lastSeenMs != null)

  const day = bookingsForDay(bookings, today)
  return {
    occupancy: { occupied, sellable, percent },
    roomsByStatus,
    arrivals: day.arrivals.length,
    departures: day.departures.length,
    inHouse: day.inHouse.length,
    dirtyRooms,
    money,
    unverified: {
      count: unverifiedPayments.length,
      oldestAgeMs: unverifiedPayments.length ? Math.max(0, now - oldest) : 0,
    },
    conflicts: findConflicts(bookings).length,
    devices: list,
    lastHeardMs: heard.length ? heard[0].lastSeenMs : null,
  }
}
