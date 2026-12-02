import { updateDoc } from 'firebase/firestore'
import { hotelDoc } from '../firebase/refs'
import { trackWrite } from './useSyncStatus'

/**
 * Replace the hotel's settings. Rules allow it only on owner and founder devices.
 * Returns at once with { committed }: the form closes on queue, never on the server ack.
 */
export function saveSettings(hotelId, settings) {
  const committed = trackWrite(updateDoc(hotelDoc(hotelId), { settings }))
  committed.catch(() => {})
  return { committed }
}
