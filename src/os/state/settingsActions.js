import { writeBatch } from 'firebase/firestore'
import { db } from '../firebase/client'
import { hotelDoc } from '../firebase/refs'
import { addAuditOp } from './auditOps'
import { auditEntry } from '../domain/audit'
import { trackWrite } from './useSyncStatus'

/** Names of the top-level settings whose value differs: never the values (they may hold account labels). */
export function changedSettingKeys(before, after) {
  const a = before ?? {}
  const b = after ?? {}
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .sort()
}

/**
 * Replace the hotel's settings. Rules allow it only on owner and founder devices.
 * `before` is the settings being replaced: the audit entry says which ones changed, so the owner
 * can tell a harmless label edit from a loosened discount limit.
 * Returns at once with { committed }: the form closes on queue, never on the server ack.
 */
export function saveSettings(hotelId, settings, ctx, before) {
  const batch = writeBatch(db)
  batch.update(hotelDoc(hotelId), { settings })
  addAuditOp(batch, { ...ctx, hotelId }, auditEntry('settings_saved', {
    entity: 'settings',
    entityId: hotelId,
    summary: { changed: changedSettingKeys(before, settings).join(',') },
  }))
  const committed = trackWrite(batch.commit())
  committed.catch(() => {})
  return { committed }
}
