import { isAvailable } from '../../domain/roomStatus'
import { isRoomFree } from '../../domain/stay'
import { t } from '../../i18n/t'

const ERROR_CODES = [
  'roomNotFree', 'roomNotReady', 'badDates', 'sameRoom', 'reasonRequired', 'badTransition', 'balanceDue', 'noBooking',
]

/** The message for a StayError thrown by a stay action. */
export const stayErrorText = (err) => t(ERROR_CODES.includes(err?.code) ? `stay.error.${err.code}` : 'stay.error.generic')

/** Rooms this stay could move into: not the current room, free for the whole stay, and ready to sell. */
export function movableRooms(rooms, bookings, booking) {
  return rooms.filter(
    (r) =>
      r.id !== booking.roomId &&
      isAvailable(r.status) &&
      isRoomFree(bookings, r.id, booking.arrival, booking.departure, booking.id),
  )
}
