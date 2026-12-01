import { useMemo } from 'react'
import { useSession } from './SessionContext'
import { useBookings } from './useBookings'
import { useHotel } from './useHotel'
import { auth } from '../firebase/client'

/**
 * The context every stay action takes ({ hotelId, staffId, role, deviceId, settings, bookings }),
 * plus the live pieces screens also need. While the live bookings load, ctx.bookings is
 * undefined so the action reads its own cache instead of an empty list.
 */
export function useStayCtx() {
  const { hotelId, staff } = useSession()
  const { bookings, loading: bookingsLoading, error: bookingsError } = useBookings(hotelId)
  const { hotel, settings } = useHotel(hotelId)

  const ctx = useMemo(
    () => ({
      hotelId,
      staffId: staff?.id,
      role: staff?.role,
      deviceId: auth.currentUser?.uid,
      settings,
      bookings: bookingsLoading ? undefined : bookings,
    }),
    [hotelId, staff, settings, bookings, bookingsLoading],
  )

  return { ctx, hotelId, staff, hotel, settings, bookings, bookingsLoading, bookingsError }
}
