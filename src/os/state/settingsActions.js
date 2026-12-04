import { writeBatch } from 'firebase/firestore'
import { db } from '../firebase/client'
import { hotelDoc } from '../firebase/refs'
import { addAuditOp } from './auditOps'
import { auditEntry } from '../domain/audit'
import { trackWrite } from './useSyncStatus'

/**
 * Replace the hotel's settings. Rules allow it only on owner and founder devices.
 * Returns at once with { committed }: the form closes on queue, never on the server ack.
 */
export function saveSettings(hotelId, settings, ctx) {
  const batch = writeBatch(db)
  batch.update(hotelDoc(hotelId), { settings })
  addAuditOp(batch, { ...ctx, hotelId }, auditEntry('settings_saved', { entity: 'settings', entityId: hotelId }))
  const committed = trackWrite(batch.commit())
  committed.catch(() => {})
  return { committed }
}
