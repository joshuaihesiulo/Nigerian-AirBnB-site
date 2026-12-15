import { doc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/client'
import { bookingsCol, bookingDoc, bookingEventsCol, guestDoc, roomDoc, roomTypesCol, ledgerCol } from '../firebase/refs'
import { eachNight, lagosToday, nightsBetween } from '../domain/dates'
import { canBookingTransition, isRoomFree } from '../domain/stay'
import { folioSummary } from '../domain/folio'
import { guestIdFromPhone, normalisePhone } from '../domain/guest'
import { isAvailable } from '../domain/roomStatus'
import { nextRef } from './bookingRef'
import { addRoomStatusOps } from './roomOps'
import { addAuditOp } from './auditOps'
import { auditEntry } from '../domain/audit'
import {
  StayError, readDoc, cachedBookings, cachedLedger, newDoc, stamp, needArgs, finish,
} from './actionBase'

export { StayError }

const SOURCES = ['walk_in', 'phone', 'whatsapp', 'other']

async function loadBookings(ctx) {
  return ctx.bookings ?? (await cachedBookings(ctx.hotelId))
}

async function loadBooking(ctx, bookingId, bookings) {
  const found = bookings.find((b) => b.id === bookingId)
  if (found) return found
  const data = await readDoc(bookingDoc(ctx.hotelId, bookingId))
  if (!data) throw new StayError('noBooking')
  return { id: bookingId, ...data }
}

/** Current room status from the cache; null when it cannot be read (never blocks offline). */
async function roomStatusOf(ctx, roomId) {
  const room = await readDoc(roomDoc(ctx.hotelId, roomId))
  return room ? room.status : null
}

// One audit entry per action, in the same batch. Summaries never hold names, phones or free text.
function audit(batch, ctx, action, bookingId, extra = {}) {
  addAuditOp(batch, ctx, auditEntry(action, { entity: 'booking', entityId: bookingId, bookingId, ...extra }))
}

function addEvent(batch, ctx, bookingId, type, data, reason = null) {
  batch.set(newDoc(bookingEventsCol(ctx.hotelId, bookingId)), { type, data, reason, ...stamp(ctx) })
}

function addCharges(batch, ctx, bookingId, nights, rateKobo) {
  for (const night of nights) {
    batch.set(newDoc(ledgerCol(ctx.hotelId)), {
      kind: 'charge', bookingId, amountKobo: rateKobo, label: 'Room night', reason: null,
      chargeType: 'room_night', night, method: null, accountId: null, reference: null,
      targetId: null, result: null, approvedBy: null, ...stamp(ctx),
    })
  }
}

function checkGuest(guest, consent, { consentRequired = true } = {}) {
  const guestId = guestIdFromPhone(guest?.phone)
  if (!guestId) throw new StayError('badPhone')
  if (consentRequired && !consent) throw new StayError('noConsent')
  return guestId
}

/**
 * Save the guest. consentAt is stamped only when the guest has actually been shown the notice
 * and agreed (walk-in, check-in). A reservation made by phone records no consent: it is taken
 * at the desk on arrival.
 */
function setGuest(batch, ctx, guestId, guest, { withConsent = true } = {}) {
  batch.set(
    guestDoc(ctx.hotelId, guestId),
    {
      name: String(guest.name ?? '').trim(),
      phone: normalisePhone(guest.phone),
      fields: guest.fields ?? {},
      ...(withConsent ? { consentAt: serverTimestamp(), consentVersion: 1 } : {}),
      updatedAt: serverTimestamp(),
      updatedBy: ctx.staffId,
    },
    { merge: true },
  )
}

async function checkRate(ctx, roomTypeId, rateKobo, rateReason) {
  if (!Number.isInteger(rateKobo) || rateKobo < 0) throw new StayError('badRate')
  const type = roomTypeId ? await readDoc(doc(roomTypesCol(ctx.hotelId), roomTypeId)) : null
  if (type && Number.isInteger(type.rateKobo) && type.rateKobo !== rateKobo && !String(rateReason ?? '').trim()) {
    throw new StayError('rateReasonRequired')
  }
}

function headFor(ctx, ref, guestId, guest, input, arrival, status, source) {
  return {
    ref,
    guestId,
    guestName: String(guest.name ?? '').trim(),
    guestPhone: normalisePhone(guest.phone),
    source,
    roomId: input.roomId,
    roomTypeId: input.roomTypeId ?? null,
    arrival,
    departure: input.departure,
    rateKobo: input.rateKobo,
    rateReason: input.rateReason ?? null,
    status,
    notes: input.notes ?? null,
    createdAt: serverTimestamp(),
    createdBy: ctx.staffId,
    deviceId: ctx.deviceId,
    updatedAt: serverTimestamp(),
    updatedBy: ctx.staffId,
  }
}

/** Walk-in: guest, booking head (in_house), events, one charge per night, room occupied. One batch. */
export async function walkIn(ctx, input) {
  needArgs(ctx)
  const arrival = lagosToday()
  if (!input.departure || nightsBetween(arrival, input.departure) < 1) throw new StayError('badDates')
  const bookings = await loadBookings(ctx)
  if (!isRoomFree(bookings, input.roomId, arrival, input.departure)) throw new StayError('roomNotFree')
  const status = await roomStatusOf(ctx, input.roomId)
  if (status !== null && !isAvailable(status)) throw new StayError('roomNotReady')
  await checkRate(ctx, input.roomTypeId, input.rateKobo, input.rateReason)
  const guestId = checkGuest(input.guest, input.consent)

  const batch = writeBatch(db)
  setGuest(batch, ctx, guestId, input.guest)
  const ref = await nextRef(ctx.hotelId)
  const head = newDoc(bookingsCol(ctx.hotelId))
  batch.set(head, headFor(ctx, ref, guestId, input.guest, input, arrival, 'in_house', 'walk_in'))
  addEvent(batch, ctx, head.id, 'created', { source: 'walk_in' })
  addEvent(batch, ctx, head.id, 'checked_in', { arrival })
  audit(batch, ctx, 'booking_created', head.id, { roomId: input.roomId, summary: { source: 'walk_in' } })
  addCharges(batch, ctx, head.id, eachNight(arrival, input.departure), input.rateKobo)
  addRoomStatusOps(batch, {
    hotelId: ctx.hotelId, roomId: input.roomId, from: status ?? 'vacant_clean', to: 'occupied',
    staffId: ctx.staffId, deviceId: ctx.deviceId,
  })
  return finish(batch, head.id)
}

/** Reservation: guest, head (reserved) and the created event. No charges. */
export async function createReservation(ctx, input) {
  needArgs(ctx)
  if (!SOURCES.includes(input.source)) throw new StayError('badSource')
  if (!input.arrival || !input.departure || nightsBetween(input.arrival, input.departure) < 1) {
    throw new StayError('badDates')
  }
  const bookings = await loadBookings(ctx)
  if (!isRoomFree(bookings, input.roomId, input.arrival, input.departure)) throw new StayError('roomNotFree')
  await checkRate(ctx, input.roomTypeId, input.rateKobo, input.rateReason)
  // No consent here: the guest has not seen the notice yet. checkIn records it.
  const guestId = checkGuest(input.guest, null, { consentRequired: false })
  // Imports must not overwrite what the hotel already knows: with keepGuestName an existing guest
  // keeps the stored name. A cache miss (offline) cannot tell, so the given name is used then.
  let guest = input.guest
  if (input.keepGuestName) {
    const stored = await readDoc(guestDoc(ctx.hotelId, guestId))
    if (stored?.name) guest = { ...guest, name: stored.name }
  }

  const batch = writeBatch(db)
  setGuest(batch, ctx, guestId, guest, { withConsent: false })
  const ref = await nextRef(ctx.hotelId)
  const head = newDoc(bookingsCol(ctx.hotelId))
  batch.set(head, headFor(ctx, ref, guestId, guest, input, input.arrival, 'reserved', input.source))
  addEvent(batch, ctx, head.id, 'created', { source: input.source })
  audit(batch, ctx, 'booking_created', head.id, { roomId: input.roomId, summary: { source: input.source } })
  return finish(batch, head.id)
}

export async function checkIn(ctx, bookingId, { consent } = {}) {
  needArgs(ctx)
  if (!consent) throw new StayError('noConsent')
  const bookings = await loadBookings(ctx)
  const b = await loadBooking(ctx, bookingId, bookings)
  if (!canBookingTransition(b.status, 'in_house')) throw new StayError('badTransition')
  const today = lagosToday()
  if (b.arrival > today) throw new StayError('notToday')
  const status = await roomStatusOf(ctx, b.roomId)
  if (status !== null && !isAvailable(status)) throw new StayError('roomNotReady')

  const batch = writeBatch(db)
  batch.update(bookingDoc(ctx.hotelId, bookingId), { status: 'in_house', updatedAt: serverTimestamp(), updatedBy: ctx.staffId })
  // The guest has now seen the notice at the desk: record the consent on their record.
  if (b.guestId) {
    batch.set(
      guestDoc(ctx.hotelId, b.guestId),
      { consentAt: serverTimestamp(), consentVersion: 1, updatedAt: serverTimestamp(), updatedBy: ctx.staffId },
      { merge: true },
    )
  }
  addEvent(batch, ctx, bookingId, 'checked_in', { arrival: today })
  audit(batch, ctx, 'checked_in', bookingId, { roomId: b.roomId })
  addCharges(batch, ctx, bookingId, eachNight(b.arrival, b.departure), b.rateKobo)
  addRoomStatusOps(batch, {
    hotelId: ctx.hotelId, roomId: b.roomId, from: status ?? 'vacant_clean', to: 'occupied',
    staffId: ctx.staffId, deviceId: ctx.deviceId,
  })
  return finish(batch, bookingId)
}

export async function extendStay(ctx, bookingId, newDeparture) {
  needArgs(ctx)
  const bookings = await loadBookings(ctx)
  const b = await loadBooking(ctx, bookingId, bookings)
  if (b.status !== 'in_house' && b.status !== 'reserved') throw new StayError('badTransition')
  if (!newDeparture || newDeparture <= b.departure) throw new StayError('badDates')
  if (!isRoomFree(bookings, b.roomId, b.departure, newDeparture, bookingId)) throw new StayError('roomNotFree')
  // Never extend a guest into a room staff have since taken out of order (null = unknown, never blocks).
  if (b.status === 'in_house' && (await roomStatusOf(ctx, b.roomId)) === 'out_of_order') {
    throw new StayError('roomNotReady')
  }

  const batch = writeBatch(db)
  batch.update(bookingDoc(ctx.hotelId, bookingId), { departure: newDeparture, updatedAt: serverTimestamp(), updatedBy: ctx.staffId })
  addEvent(batch, ctx, bookingId, 'extended', { from: b.departure, to: newDeparture })
  audit(batch, ctx, 'stay_extended', bookingId, { summary: { departure: newDeparture } })
  if (b.status === 'in_house') addCharges(batch, ctx, bookingId, eachNight(b.departure, newDeparture), b.rateKobo)
  return finish(batch, bookingId)
}

export async function moveRoom(ctx, bookingId, toRoomId, reason) {
  needArgs(ctx)
  if (!String(reason ?? '').trim()) throw new StayError('reasonRequired')
  const bookings = await loadBookings(ctx)
  const b = await loadBooking(ctx, bookingId, bookings)
  if (b.status !== 'in_house' && b.status !== 'reserved') throw new StayError('badTransition')
  if (!toRoomId || toRoomId === b.roomId) throw new StayError('sameRoom')
  if (!isRoomFree(bookings, toRoomId, b.arrival, b.departure, bookingId)) throw new StayError('roomNotFree')
  const inHouse = b.status === 'in_house'
  const toStatus = inHouse ? await roomStatusOf(ctx, toRoomId) : null
  if (inHouse && toStatus !== null && !isAvailable(toStatus)) throw new StayError('roomNotReady')

  const batch = writeBatch(db)
  batch.update(bookingDoc(ctx.hotelId, bookingId), { roomId: toRoomId, updatedAt: serverTimestamp(), updatedBy: ctx.staffId })
  addEvent(batch, ctx, bookingId, 'moved', { from: b.roomId, to: toRoomId }, reason.trim())
  audit(batch, ctx, 'room_moved', bookingId, { roomId: toRoomId, reason: reason.trim() })
  if (inHouse) {
    const common = { hotelId: ctx.hotelId, staffId: ctx.staffId, deviceId: ctx.deviceId }
    addRoomStatusOps(batch, { ...common, roomId: b.roomId, from: 'occupied', to: 'dirty' })
    addRoomStatusOps(batch, { ...common, roomId: toRoomId, from: toStatus ?? 'vacant_clean', to: 'occupied' })
  }
  return finish(batch, bookingId)
}

/**
 * Check out. With a balance and settings.checkoutWithBalance === 'block' it needs
 * override = { managerId } from a manager PIN the UI verified. Nights not stayed are
 * never reversed here: staff reverse them explicitly.
 */
export async function checkOut(ctx, bookingId, { override, entries } = {}) {
  needArgs(ctx)
  const bookings = await loadBookings(ctx)
  const b = await loadBooking(ctx, bookingId, bookings)
  if (!canBookingTransition(b.status, 'checked_out')) throw new StayError('badTransition')
  const ledger = entries ?? (await cachedLedger(ctx.hotelId, bookingId))
  const { balanceKobo } = folioSummary(ledger)
  if (balanceKobo > 0 && ctx.settings?.checkoutWithBalance === 'block' && !override?.managerId) {
    throw new StayError('balanceDue')
  }

  const batch = writeBatch(db)
  batch.update(bookingDoc(ctx.hotelId, bookingId), { status: 'checked_out', updatedAt: serverTimestamp(), updatedBy: ctx.staffId })
  addEvent(batch, ctx, bookingId, 'checked_out', { balanceKobo, overriddenBy: override?.managerId ?? null })
  audit(batch, ctx, 'checked_out', bookingId, {
    roomId: b.roomId,
    ...(override?.managerId ? { summary: { overriddenBy: override.managerId } } : {}),
  })
  // Only turn the room dirty when it really is occupied (or unknown, offline). If staff changed it
  // meanwhile (out of order, already dirty), leave it: the history must not claim a false "from".
  const roomStatus = await roomStatusOf(ctx, b.roomId)
  if (roomStatus === null || roomStatus === 'occupied') {
    addRoomStatusOps(batch, {
      hotelId: ctx.hotelId, roomId: b.roomId, from: 'occupied', to: 'dirty',
      staffId: ctx.staffId, deviceId: ctx.deviceId,
    })
  }
  return finish(batch, bookingId)
}

async function closeReserved(ctx, bookingId, reason, to) {
  needArgs(ctx)
  if (!String(reason ?? '').trim()) throw new StayError('reasonRequired')
  const bookings = await loadBookings(ctx)
  const b = await loadBooking(ctx, bookingId, bookings)
  if (!canBookingTransition(b.status, to)) throw new StayError('badTransition')
  const batch = writeBatch(db)
  batch.update(bookingDoc(ctx.hotelId, bookingId), { status: to, updatedAt: serverTimestamp(), updatedBy: ctx.staffId })
  addEvent(batch, ctx, bookingId, to, {}, reason.trim())
  audit(batch, ctx, to === 'cancelled' ? 'cancelled' : 'no_show', bookingId, { reason: reason.trim() })
  return finish(batch, bookingId)
}

export const cancelBooking = (ctx, bookingId, reason) => closeReserved(ctx, bookingId, reason, 'cancelled')
export const markNoShow = (ctx, bookingId, reason) => closeReserved(ctx, bookingId, reason, 'no_show')
