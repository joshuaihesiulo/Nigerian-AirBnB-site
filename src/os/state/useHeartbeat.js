import { useEffect } from 'react'
import { setDoc, serverTimestamp } from 'firebase/firestore'
import { auth } from '../firebase/client'
import { devicesDoc } from '../firebase/refs'
import { trackWrite } from './useSyncStatus'

const EVERY_MS = 120000

/** Tell the hotel this device is alive: devices/{uid}.lastSeenAt, every 2 min and on becoming visible. */
export function useHeartbeat(hotelId, enabled) {
  useEffect(() => {
    if (!hotelId || !enabled) return undefined
    const beat = () => {
      const uid = auth.currentUser?.uid
      if (!uid) return
      // Fire and forget: a failed heartbeat is itself the signal (the owner sees the age grow).
      // Background: not shown as one of the user's changes waiting.
      const write = setDoc(devicesDoc(hotelId, uid), { lastSeenAt: serverTimestamp() }, { merge: true })
      trackWrite(write, { background: true }).catch(() => {})
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat()
    }
    beat()
    const timer = setInterval(beat, EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [hotelId, enabled])
}
