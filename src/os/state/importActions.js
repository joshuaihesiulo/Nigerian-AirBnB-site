import { writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/client'
import { auditCol, roomDoc, roomTypesCol } from '../firebase/refs'
import { auditEntry } from '../domain/audit'
import { MAX_IMPORT_ROWS } from '../domain/importCsv'
import { addAuditOp } from './auditOps'
import { StayError, newDoc, needArgs } from './actionBase'
import { createReservation } from './stayActions'
import { trackWrite } from './useSyncStatus'

// A Firestore batch holds 500 writes. Stay well under it: 399 data writes plus the audit entry.
const BATCH_DATA_OPS = 399
const DEFAULT_CAPACITY = 2

/**
 * Create the rooms (and any new room types) from validated import rows. Rules allow it on owner and
 * founder devices only. New room types go in their own first batch; the rooms are written only if
 * that batch is saved, so rooms never point at a type that does not exist. Rooms are chunked into
 * batches of at most 400 writes. Every audit entry of one import carries the same import id and
 * counts only. `committed` never rejects: it resolves to { savedRooms, failedRooms, savedTypes,
 * failedTypes } so a partly failed import is reported honestly.
 * The caller must have checked the rows against a server-confirmed, current room list: a room doc
 * id is the room number, so a clash would overwrite an existing room (status included).
 */
export async function importRooms(hotelId, rows, ctx) {
  needArgs({ ...ctx, hotelId })
  if (!rows?.length) throw new StayError('nothingToImport')
  if (rows.length > MAX_IMPORT_ROWS) throw new StayError('tooManyRows')

  const importId = newDoc(auditCol(hotelId)).id
  const actx = { ...ctx, hotelId }
  const auditFor = (batch, rooms, types) =>
    addAuditOp(batch, actx, auditEntry('rooms_imported', { entity: 'room', entityId: importId, summary: { rooms, types } }))

  // One new type doc per distinct (case-insensitive) name.
  const typeIds = new Map()
  const typeOps = []
  for (const r of rows) {
    if (r.typeId) continue
    const key = r.typeName.toLowerCase()
    if (typeIds.has(key)) continue
    const ref = newDoc(roomTypesCol(hotelId))
    typeIds.set(key, ref.id)
    typeOps.push({
      ref,
      data: { name: r.typeName, rateKobo: r.rateKobo, capacity: DEFAULT_CAPACITY, createdAt: serverTimestamp(), createdBy: ctx.staffId },
    })
  }
  const roomOps = rows.map((r) => ({
    ref: roomDoc(hotelId, r.number),
    data: {
      number: r.number,
      floor: r.floor,
      typeId: r.typeId ?? typeIds.get(r.typeName.toLowerCase()),
      status: 'vacant_clean',
      updatedAt: serverTimestamp(),
      updatedBy: ctx.staffId,
    },
  }))

  const settle = (promise) => promise.then(() => true, () => false)

  const writeRooms = () => {
    const chunks = []
    for (let i = 0; i < roomOps.length; i += BATCH_DATA_OPS) chunks.push(roomOps.slice(i, i + BATCH_DATA_OPS))
    const pending = chunks.map((chunk) => {
      const batch = writeBatch(db)
      for (const op of chunk) batch.set(op.ref, op.data)
      auditFor(batch, chunk.length, 0)
      const tracked = trackWrite(batch.commit())
      tracked.catch(() => {})
      return settle(tracked).then((ok) => ({ ok, rooms: chunk.length }))
    })
    return Promise.all(pending).then((results) => ({
      savedRooms: results.filter((r) => r.ok).reduce((n, r) => n + r.rooms, 0),
      failedRooms: results.filter((r) => !r.ok).reduce((n, r) => n + r.rooms, 0),
    }))
  }

  let committed
  if (typeOps.length === 0) {
    committed = writeRooms().then((r) => ({ ...r, savedTypes: 0, failedTypes: 0 }))
  } else {
    const typeBatch = writeBatch(db)
    for (const op of typeOps) typeBatch.set(op.ref, op.data)
    auditFor(typeBatch, 0, typeOps.length)
    const tracked = trackWrite(typeBatch.commit())
    tracked.catch(() => {})
    committed = settle(tracked).then(async (ok) => {
      if (!ok) return { savedRooms: 0, failedRooms: roomOps.length, savedTypes: 0, failedTypes: typeOps.length }
      const r = await writeRooms()
      return { ...r, savedTypes: typeOps.length, failedTypes: 0 }
    })
  }
  return { id: importId, committed, created: rows.length }
}

/**
 * Create each validated reservation through the existing reservation action, one after the other
 * (booking refs come from a local counter). Refusals are collected per source line and the rest go
 * on. `committed` resolves, never rejects, to { saved, failed } once the server has answered.
 */
export async function importReservations(hotelId, rows, ctx) {
  needArgs({ ...ctx, hotelId })
  if (rows.length > MAX_IMPORT_ROWS) throw new StayError('tooManyRows')
  const failed = []
  const commits = []
  let created = 0
  for (const row of rows) {
    const { line, ...input } = row
    try {
      const res = await createReservation({ ...ctx, hotelId }, { ...input, keepGuestName: true })
      res.committed.catch(() => {})
      commits.push(res.committed)
      created += 1
    } catch (e) {
      failed.push({ line, code: e?.code ?? 'unknown' })
    }
  }
  const committed = Promise.all(commits.map((c) => c.then(() => true, () => false))).then((oks) => ({
    saved: oks.filter(Boolean).length,
    failed: oks.filter((ok) => !ok).length,
  }))
  return { created, failed, committed }
}
