import { getDoc, getDocs } from 'firebase/firestore'
import { hotelDoc, roomsCol, bookingsCol, guestsCol, ledgerCol, auditCol } from '../firebase/refs'
import { buildZip } from '../domain/exportData'
import { mergeSettings } from '../domain/settings'

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }))

/** Guests of a hotel (cache when offline). */
export async function readGuests(hotelId) {
  return rows(await getDocs(guestsCol(hotelId)))
}

/** Everything the export needs, read once. Firestore answers from its cache when offline. */
export async function readAllForExport(hotelId) {
  const [hotelSnap, rooms, bookings, guests, ledger, audit] = await Promise.all([
    getDoc(hotelDoc(hotelId)),
    getDocs(roomsCol(hotelId)),
    getDocs(bookingsCol(hotelId)),
    getDocs(guestsCol(hotelId)),
    getDocs(ledgerCol(hotelId)),
    getDocs(auditCol(hotelId)),
  ])
  const hotel = hotelSnap.exists() ? { id: hotelSnap.id, ...hotelSnap.data() } : null
  return {
    hotel,
    settings: mergeSettings(hotel?.settings),
    rooms: rows(rooms),
    bookings: rows(bookings),
    guests: rows(guests),
    ledger: rows(ledger),
    audit: rows(audit),
  }
}

/** Save files as a ZIP on this device through a temporary download link. */
export function downloadZip(files, filename) {
  const url = URL.createObjectURL(new Blob([buildZip(files)], { type: 'application/zip' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoking at once cancels the download in some browsers (older Safari, Android webviews).
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
