import { useMemo } from 'react'
import { useBookings } from './useBookings'
import { useLedger } from './useLedger'
import { findConflicts } from '../domain/stay'

/** Numbers for the nav: payments still waiting for a check, and double-booked pairs. */
export function useNavCounts(hotelId) {
  const { bookings } = useBookings(hotelId)
  const { entries } = useLedger(hotelId, { unverified: true })
  const conflicts = useMemo(() => findConflicts(bookings).length, [bookings])
  return { unverified: entries.length, conflicts }
}
