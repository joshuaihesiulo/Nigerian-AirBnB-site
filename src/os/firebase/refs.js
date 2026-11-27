import { doc, collection } from 'firebase/firestore'
import { db } from './client'

export const hotelDoc = (hotelId) => doc(db, 'hotels', hotelId)
export const roomsCol = (hotelId) => collection(db, 'hotels', hotelId, 'rooms')
export const roomTypesCol = (hotelId) => collection(db, 'hotels', hotelId, 'roomTypes')
export const staffCol = (hotelId) => collection(db, 'hotels', hotelId, 'staff')
export const devicesDoc = (hotelId, uid) => doc(db, 'hotels', hotelId, 'devices', uid)
export const ledgerCol = (hotelId) => collection(db, 'hotels', hotelId, 'ledger')
export const roomDoc = (hotelId, roomId) => doc(db, 'hotels', hotelId, 'rooms', roomId)
export const roomHistoryCol = (hotelId, roomId) => collection(db, 'hotels', hotelId, 'rooms', roomId, 'history')
