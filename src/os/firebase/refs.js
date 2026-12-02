import { doc, collection } from 'firebase/firestore'
import { db } from './client'

export const hotelDoc = (hotelId) => doc(db, 'hotels', hotelId)
export const roomsCol = (hotelId) => collection(db, 'hotels', hotelId, 'rooms')
export const roomTypesCol = (hotelId) => collection(db, 'hotels', hotelId, 'roomTypes')
export const staffCol = (hotelId) => collection(db, 'hotels', hotelId, 'staff')
export const devicesDoc = (hotelId, uid) => doc(db, 'hotels', hotelId, 'devices', uid)
export const devicesCol = (hotelId) => collection(db, 'hotels', hotelId, 'devices')
export const ledgerCol = (hotelId) => collection(db, 'hotels', hotelId, 'ledger')
export const roomDoc = (hotelId, roomId) => doc(db, 'hotels', hotelId, 'rooms', roomId)
export const bookingsCol = (hotelId) => collection(db, 'hotels', hotelId, 'bookings')
export const bookingDoc = (hotelId, id) => doc(db, 'hotels', hotelId, 'bookings', id)
export const bookingEventsCol = (hotelId, bookingId) => collection(db, 'hotels', hotelId, 'bookings', bookingId, 'events')
export const guestDoc = (hotelId, guestId) => doc(db, 'hotels', hotelId, 'guests', guestId)
export const roomHistoryCol =(hotelId, roomId) => collection(db, 'hotels', hotelId, 'rooms', roomId, 'history')
