// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  getDocs,
  query,
  where,
  collectionGroup,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore'

let env

// A valid room history entry written by device u1; override fields per test.
const history = (over = {}) => ({
  from: 'occupied',
  to: 'dirty',
  staffId: 's1',
  at: serverTimestamp(),
  clientAt: Date.now(),
  deviceId: 'u1',
  ...over,
})

// A valid ledger entry written by device u1.
const ledgerEntry = (over = {}) => ({
  kind: 'payment',
  bookingId: 'b1',
  amountKobo: 500000,
  label: 'Cash',
  staffId: 's1',
  deviceId: 'u1',
  at: serverTimestamp(),
  clientAt: Date.now(),
  ...over,
})

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-solace-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})

afterAll(async () => {
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'hotels/h1/devices/u1'), { uid: 'u1', role: 'reception' })
    await setDoc(doc(db, 'hotels/h1/devices/owner1'), { role: 'owner' })
    await setDoc(doc(db, 'hotels/h2/devices/u2'), { uid: 'u2', role: 'owner' })
    await setDoc(doc(db, 'hotels/h1/rooms/r1'), { number: '101', floor: 1, typeId: 'std', status: 'occupied' })
    await setDoc(doc(db, 'hotels/h2/rooms/r1'), { number: '201' })
    await setDoc(doc(db, 'hotels/h1/ledger/l1'), { amountKobo: 100, bookingId: 'b1' })
    await setDoc(doc(db, 'hotels/h1/staff/s1'), { name: 'A' })
  })
})

describe('firestore rules', () => {
  it('lets a device of h1 read its own hotel rooms', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(getDoc(doc(db, 'hotels/h1/rooms/r1')))
  })

  it('denies a device of h1 reading hotel h2 (wrong-hotel read)', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDoc(doc(db, 'hotels/h2/rooms/r1')))
  })

  it('denies unauthenticated reads', async () => {
    const db = env.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(db, 'hotels/h1/rooms/r1')))
  })

  it('allows ledger create, denies update and delete', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(addDoc(collection(db, 'hotels/h1/ledger'), ledgerEntry()))
    await assertFails(updateDoc(doc(db, 'hotels/h1/ledger/l1'), { amountKobo: 1 }))
    await assertFails(deleteDoc(doc(db, 'hotels/h1/ledger/l1')))
  })

  it('denies a receptionist writing staff, allows an owner', async () => {
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(rec, 'hotels/h1/staff/s2'), { name: 'B' }))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/staff/s2'), { name: 'B' }))
  })

  it('denies a receptionist writing devices', async () => {
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(rec, 'hotels/h1/devices/u3'), { role: 'owner' }))
  })

  it('locks a device out once its devices doc is deleted (revoked device)', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(getDoc(doc(db, 'hotels/h1/rooms/r1')))
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), 'hotels/h1/devices/u1'))
    })
    await assertFails(getDoc(doc(db, 'hotels/h1/rooms/r1')))
  })

  it('lets a device find its own devices doc by collection group', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const snap = await assertSucceeds(getDocs(query(collectionGroup(db, 'devices'), where('uid', '==', 'u1'))))
    expect(snap.size).toBe(1)
    expect(snap.docs[0].ref.parent.parent.id).toBe('h1')
  })

  it('denies a collection-group lookup of another uid devices doc', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDocs(query(collectionGroup(db, 'devices'), where('uid', '==', 'u2'))))
  })

  it('denies an unfiltered collection-group devices listing and unauthenticated lookup', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDocs(collectionGroup(db, 'devices')))
    const anon = env.unauthenticatedContext().firestore()
    await assertFails(getDocs(query(collectionGroup(anon, 'devices'), where('uid', '==', 'u1'))))
  })

  it('still denies hotel A reading hotel B after the collection-group rule', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDoc(doc(db, 'hotels/h2/devices/u2')))
    await assertFails(getDoc(doc(db, 'hotels/h2/rooms/r1')))
  })

  it('lets an enrolled device update a room status and create a history entry', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(
      updateDoc(doc(db, 'hotels/h1/rooms/r1'), { status: 'dirty', updatedAt: serverTimestamp(), updatedBy: 's1' }),
    )
    await assertSucceeds(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history()))
  })

  it('denies a room update that changes number, floor or type', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(updateDoc(doc(db, 'hotels/h1/rooms/r1'), { number: '999' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/rooms/r1'), { floor: 9 }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/rooms/r1'), { typeId: 'suite', status: 'dirty' }))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertFails(updateDoc(doc(owner, 'hotels/h1/rooms/r1'), { number: '999' }))
  })

  it('denies a room update to a status outside the six', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(updateDoc(doc(db, 'hotels/h1/rooms/r1'), { status: 'clean' }))
  })

  it('treats a setDoc over an existing room as an update: a new number is denied', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(
      setDoc(doc(db, 'hotels/h1/rooms/r1'), { number: '102', floor: 1, typeId: 'std', status: 'vacant_clean' }),
    )
  })

  it('lets only an owner device create a new room', async () => {
    const room = { number: '102', floor: 1, typeId: 'std', status: 'vacant_clean' }
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(rec, 'hotels/h1/rooms/102'), room))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/rooms/102'), room))
  })

  it('denies room delete by reception, allows it by the owner', async () => {
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(deleteDoc(doc(rec, 'hotels/h1/rooms/r1')))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertSucceeds(deleteDoc(doc(owner, 'hotels/h1/rooms/r1')))
  })

  it('denies a history entry with a forged deviceId', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ deviceId: 'owner1' })))
  })

  it('denies a history entry whose at is not the request time', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(
      addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ at: Timestamp.fromMillis(Date.now() - 3600000) })),
    )
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ at: Date.now() })))
  })

  it('denies a history entry with an extra field', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ note: 'x' })))
  })

  it('denies a history entry with a bad status', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ to: 'clean' })))
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ from: 'nope' })))
  })

  it('denies a history entry with a missing or non-integer clientAt', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const noClientAt = history()
    delete noClientAt.clientAt
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), noClientAt))
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ clientAt: 1.5 })))
    await assertFails(addDoc(collection(db, 'hotels/h1/rooms/r1/history'), history({ clientAt: '1' })))
  })

  it('still protects ledger, staff and devices after the room rule change', async () => {
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(updateDoc(doc(rec, 'hotels/h1/ledger/l1'), { amountKobo: 1 }))
    await assertFails(deleteDoc(doc(rec, 'hotels/h1/ledger/l1')))
    await assertFails(updateDoc(doc(rec, 'hotels/h1/staff/s1'), { name: 'Z' }))
    await assertFails(deleteDoc(doc(rec, 'hotels/h1/staff/s1')))
    await assertFails(updateDoc(doc(rec, 'hotels/h1/devices/u1'), { role: 'owner' }))
    await assertFails(setDoc(doc(rec, 'hotels/h1/devices/u9'), { uid: 'u9', role: 'owner' }))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertFails(updateDoc(doc(owner, 'hotels/h1/ledger/l1'), { amountKobo: 1 }))
  })

  it('room history is create-only: update and delete are denied', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'hotels/h1/rooms/r1/history/e1'), { from: 'occupied', to: 'dirty' })
    })
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(getDoc(doc(db, 'hotels/h1/rooms/r1/history/e1')))
    await assertFails(updateDoc(doc(db, 'hotels/h1/rooms/r1/history/e1'), { to: 'vacant_clean' }))
    await assertFails(setDoc(doc(db, 'hotels/h1/rooms/r1/history/e1'), { from: 'x', to: 'y' }))
    await assertFails(deleteDoc(doc(db, 'hotels/h1/rooms/r1/history/e1')))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertFails(deleteDoc(doc(owner, 'hotels/h1/rooms/r1/history/e1')))
  })

  it('denies a device of h1 writing or reading hotel h2 room history', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'hotels/h2/rooms/r1/history/e1'), { to: 'dirty' })
    })
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(addDoc(collection(db, 'hotels/h2/rooms/r1/history'), { to: 'dirty' }))
    await assertFails(getDoc(doc(db, 'hotels/h2/rooms/r1/history/e1')))
    const anon = env.unauthenticatedContext().firestore()
    await assertFails(addDoc(collection(anon, 'hotels/h1/rooms/r1/history'), { to: 'dirty' }))
  })

  it('lets any device read room types but only an owner write them', async () => {
    const type = { name: 'Standard', rateKobo: 100, capacity: 2 }
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(rec, 'hotels/h1/roomTypes/t1'), type))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/roomTypes/t1'), type))
    await assertSucceeds(getDoc(doc(rec, 'hotels/h1/roomTypes/t1')))
  })

  it('has no wildcard: an unlisted subcollection is denied, so no fake devices doc can be planted', async () => {
    const rec = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(rec, 'hotels/h1/foo/x'), { a: 1 }))
    await assertFails(setDoc(doc(rec, 'hotels/h1/foo/x/devices/y'), { uid: 'u1', role: 'owner' }))
    const owner = env.authenticatedContext('owner1').firestore()
    await assertFails(setDoc(doc(owner, 'hotels/h1/foo/x/devices/y'), { uid: 'owner1', role: 'owner' }))
  })

  it('denies everything outside hotels by default', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDoc(doc(db, 'other/x')))
  })
})

// ---- Plan 2 Task 3: bookings, events, guests, ledger validation ----
const booking = (over = {}) => ({
  ref: 'FD-0001',
  guestId: 'p2348012345678',
  guestName: 'Ada',
  guestPhone: '+2348012345678',
  source: 'walk_in',
  roomId: 'r1',
  roomTypeId: 'std',
  arrival: '2026-12-01',
  departure: '2026-12-03',
  rateKobo: 2500000,
  rateReason: '',
  status: 'in_house',
  notes: '',
  createdAt: serverTimestamp(),
  createdBy: 's1',
  deviceId: 'u1',
  updatedAt: serverTimestamp(),
  updatedBy: 's1',
  ...over,
})
const bevent = (over = {}) => ({
  type: 'created',
  data: {},
  reason: '',
  staffId: 's1',
  deviceId: 'u1',
  at: serverTimestamp(),
  clientAt: Date.now(),
  ...over,
})

describe('bookings, guests and ledger rules', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'hotels/h1/bookings/b1'), { ref: 'FD-0001', source: 'walk_in', rateKobo: 100, status: 'reserved', roomId: 'r1', departure: '2026-12-03' })
      await setDoc(doc(db, 'hotels/h1/bookings/b1/events/e1'), { type: 'created' })
      await setDoc(doc(db, 'hotels/h1/guests/p1'), { name: 'Ada' })
      await setDoc(doc(db, 'hotels/h2/bookings/b1'), { ref: 'X' })
    })
  })

  it('allows a booking create by the device, denies a forged deviceId or bad status', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/bookings/b2'), booking()))
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/bookings/b3'), booking({ status: 'reserved' })))
    await assertFails(setDoc(doc(db, 'hotels/h1/bookings/b4'), booking({ deviceId: 'someone-else' })))
    await assertFails(setDoc(doc(db, 'hotels/h1/bookings/b5'), booking({ status: 'checked_out' })))
  })

  it('allows updating status, roomId, departure; denies ref, source, rateKobo', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(updateDoc(doc(db, 'hotels/h1/bookings/b1'), { status: 'in_house', updatedAt: serverTimestamp(), updatedBy: 's1' }))
    await assertSucceeds(updateDoc(doc(db, 'hotels/h1/bookings/b1'), { roomId: 'r2', departure: '2026-12-05' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/b1'), { status: 'bogus' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/b1'), { ref: 'FD-9999' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/b1'), { source: 'phone' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/b1'), { rateKobo: 1 }))
  })

  it('validates booking money, keys and server time on create', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const put = (id, over) => setDoc(doc(db, 'hotels/h1/bookings/' + id), booking(over))
    await assertFails(put('m1', { rateKobo: 10.5 }))
    await assertFails(put('m2', { rateKobo: -1 }))
    await assertFails(put('m3', { rateKobo: '25000' }))
    const noRate = booking()
    delete noRate.rateKobo
    await assertFails(setDoc(doc(db, 'hotels/h1/bookings/m4'), noRate))
    await assertFails(put('m5', { extra: 'x' }))
    await assertFails(put('m6', { createdAt: Timestamp.fromMillis(1) }))
    await assertSucceeds(put('m7', { rateKobo: 0, rateReason: null, notes: null }))
    const lean = booking()
    delete lean.rateReason
    delete lean.notes
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/bookings/m8'), lean))
  })

  it('keeps closed stays closed: no reopening from checked_out, cancelled or no_show', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const c = ctx.firestore()
      await setDoc(doc(c, 'hotels/h1/bookings/co'), { status: 'checked_out', roomId: 'r1', departure: '2026-12-03' })
      await setDoc(doc(c, 'hotels/h1/bookings/ca'), { status: 'cancelled', roomId: 'r1', departure: '2026-12-03' })
      await setDoc(doc(c, 'hotels/h1/bookings/ns'), { status: 'no_show', roomId: 'r1', departure: '2026-12-03' })
    })
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/co'), { status: 'in_house' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/ca'), { status: 'reserved' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/ns'), { status: 'in_house' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/co'), { departure: '2026-12-09' }))
  })

  it('denies booking delete, even for an owner', async () => {
    await assertFails(deleteDoc(doc(env.authenticatedContext('u1').firestore(), 'hotels/h1/bookings/b1')))
    await assertFails(deleteDoc(doc(env.authenticatedContext('owner1').firestore(), 'hotels/h1/bookings/b1')))
  })

  it('allows a booking event create, denies update, delete and bad events', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(addDoc(collection(db, 'hotels/h1/bookings/b1/events'), bevent()))
    await assertFails(addDoc(collection(db, 'hotels/h1/bookings/b1/events'), bevent({ deviceId: 'other' })))
    await assertFails(addDoc(collection(db, 'hotels/h1/bookings/b1/events'), bevent({ at: Timestamp.fromMillis(1) })))
    await assertFails(addDoc(collection(db, 'hotels/h1/bookings/b1/events'), bevent({ type: 'teleported' })))
    await assertFails(addDoc(collection(db, 'hotels/h1/bookings/b1/events'), bevent({ extra: 1 })))
    await assertFails(updateDoc(doc(db, 'hotels/h1/bookings/b1/events/e1'), { type: 'cancelled' }))
    await assertFails(deleteDoc(doc(db, 'hotels/h1/bookings/b1/events/e1')))
    await assertFails(deleteDoc(doc(env.authenticatedContext('owner1').firestore(), 'hotels/h1/bookings/b1/events/e1')))
  })

  it('validates ledger entries: float, negative, unknown kind, forged device denied; valid ok', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const col = collection(db, 'hotels/h1/ledger')
    await assertFails(addDoc(col, ledgerEntry({ amountKobo: 10.5 })))
    await assertFails(addDoc(col, ledgerEntry({ amountKobo: -1 })))
    await assertFails(addDoc(col, ledgerEntry({ kind: 'gift' })))
    await assertFails(addDoc(col, ledgerEntry({ deviceId: 'other' })))
    await assertFails(addDoc(col, ledgerEntry({ at: Timestamp.fromMillis(1) })))
    await assertSucceeds(addDoc(col, ledgerEntry()))
    for (const kind of ['charge', 'discount']) {
      await assertSucceeds(addDoc(col, ledgerEntry({ kind })))
    }
  })

  it('ledger: positive amounts, known fields only, verification carries zero and a result', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const col = collection(db, 'hotels/h1/ledger')
    await assertFails(addDoc(col, ledgerEntry({ amountKobo: 0 })))
    await assertFails(addDoc(col, ledgerEntry({ surprise: true })))
    const verify = { kind: 'verification', amountKobo: 0, targetId: 'l1', result: 'verified' }
    await assertSucceeds(addDoc(col, ledgerEntry(verify)))
    await assertFails(addDoc(col, ledgerEntry({ ...verify, amountKobo: 500 })))
    await assertFails(addDoc(col, ledgerEntry({ ...verify, result: 'maybe' })))
  })

  it('ledger: a reversal or verification must point at an existing entry of the same booking', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const col = collection(db, 'hotels/h1/ledger')
    await assertSucceeds(addDoc(col, ledgerEntry({ kind: 'reversal', targetId: 'l1' })))
    await assertFails(addDoc(col, ledgerEntry({ kind: 'reversal' })))
    await assertFails(addDoc(col, ledgerEntry({ kind: 'reversal', targetId: 'nope' })))
    await assertFails(addDoc(col, ledgerEntry({ kind: 'reversal', targetId: 'l1', bookingId: 'b2' })))
    await assertFails(addDoc(col, ledgerEntry({ kind: 'verification', amountKobo: 0, targetId: 'nope', result: 'verified' })))
  })

  it('lets a device write guests (merge) but never delete them', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/guests/p2'), { name: 'Bo', phone: '+234801' }, { merge: true }))
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/guests/p2'), { fields: { address: 'x' } }, { merge: true }))
    await assertSucceeds(getDoc(doc(db, 'hotels/h1/guests/p1')))
    await assertFails(deleteDoc(doc(db, 'hotels/h1/guests/p1')))
    await assertFails(deleteDoc(doc(env.authenticatedContext('owner1').firestore(), 'hotels/h1/guests/p1')))
  })

  it('denies a device of h1 reading or writing h2 bookings and guests', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDoc(doc(db, 'hotels/h2/bookings/b1')))
    await assertFails(setDoc(doc(db, 'hotels/h2/bookings/b9'), booking()))
    await assertFails(setDoc(doc(db, 'hotels/h2/guests/p1'), { name: 'x' }))
    await assertFails(addDoc(collection(db, 'hotels/h2/bookings/b1/events'), bevent()))
  })
})

const auditEntry = (over = {}) => ({
  action: 'checked_in',
  entity: 'booking',
  entityId: 'b1',
  bookingId: 'b1',
  staffId: 's1',
  deviceId: 'u1',
  at: serverTimestamp(),
  clientAt: Date.now(),
  ...over,
})

describe('audit, heartbeat, shifts, metrics and practice rules', () => {
  it('audit: create-only, own deviceId, server time, no extra keys', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const col = collection(db, 'hotels/h1/audit')
    await assertSucceeds(addDoc(col, auditEntry()))
    await assertFails(addDoc(col, auditEntry({ deviceId: 'other' })))
    await assertFails(addDoc(col, auditEntry({ extra: 1 })))
    await assertFails(addDoc(col, auditEntry({ at: Timestamp.fromMillis(1) })))
    await assertFails(addDoc(col, auditEntry({ entity: 'stranger' })))
    await assertSucceeds(addDoc(col, auditEntry({ entity: 'guest' })))
    const ref = await addDoc(col, auditEntry())
    await assertFails(updateDoc(ref, { reason: 'x' }))
    await assertFails(deleteDoc(ref))
    await assertFails(addDoc(collection(db, 'hotels/h2/audit'), auditEntry()))
  })

  it('devices: a device may update only its own lastSeenAt', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(updateDoc(doc(db, 'hotels/h1/devices/u1'), { lastSeenAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/devices/u1'), { role: 'owner' }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/devices/owner1'), { lastSeenAt: serverTimestamp() }))
  })

  it('shifts: open, close once, never reopen or delete', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const ref = doc(db, 'hotels/h1/shifts/sh1')
    const open = { status: 'open', openedBy: 's1', openedAt: Date.now(), openingCashKobo: 1000000, deviceId: 'u1' }
    await assertSucceeds(setDoc(ref, open))
    const close = {
      status: 'closed', closedAt: Date.now(), countedCashKobo: 1000000, expectedCashKobo: 1000000,
      totals: {}, unverifiedCount: 0, signedOffBy: 's1',
    }
    await assertFails(updateDoc(ref, { ...close, openingCashKobo: 1 }))
    await assertFails(updateDoc(ref, { ...close, countedCashKobo: -5 }))
    await assertSucceeds(updateDoc(ref, close))
    await assertFails(updateDoc(ref, close))
    await assertFails(updateDoc(ref, { status: 'open' }))
    await assertFails(deleteDoc(ref))
    await assertFails(setDoc(doc(db, 'hotels/h1/shifts/sh2'), { ...open, status: 'closed' }))
  })

  it('metrics: own device only and never a staff id', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const ref = doc(db, 'hotels/h1/metrics/2026-12-02__u1')
    await assertSucceeds(setDoc(ref, { day: '2026-12-02', deviceId: 'u1', checkIns: 1 }, { merge: true }))
    await assertFails(setDoc(ref, { day: '2026-12-02', deviceId: 'u1', staffId: 's1' }, { merge: true }))
    await assertFails(setDoc(doc(db, 'hotels/h1/metrics/x'), { day: 'd', deviceId: 'other' }))
  })

  it('practice hotel: enrolled device has full access to its own, not another hotel or an outsider', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(setDoc(doc(db, 'hotels/h1__practice1/rooms/p1'), { number: '1', status: 'vacant_clean' }))
    await assertSucceeds(getDoc(doc(db, 'hotels/h1__practice1/rooms/p1')))
    await assertSucceeds(setDoc(doc(db, 'hotels/h1__practice1'), { name: 'Practice', practice: true }))
    await assertFails(getDoc(doc(db, 'hotels/h2__practice1/rooms/p1')))
    const outsider = env.authenticatedContext('nobody').firestore()
    await assertFails(getDoc(doc(outsider, 'hotels/h1__practice1/rooms/p1')))
  })

  it('real hotel stays gated: reception is still not an admin there', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(db, 'hotels/h1'), { name: 'x' }))
    await assertFails(setDoc(doc(db, 'hotels/h1/staff/s9'), { name: 'x' }))
  })
})

const paperCheck = (over = {}) => ({
  day: '2026-12-02',
  paperGuests: 5,
  paperCashKobo: 1000000,
  systemGuests: 4,
  systemCashKobo: 900000,
  note: '',
  staffId: 's1',
  at: serverTimestamp(),
  ...over,
})

describe('fix wave rules (2026-12-05)', () => {
  it('heartbeat: lastSeenAt must be the server time, never a future value (M-3)', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(updateDoc(doc(db, 'hotels/h1/devices/u1'), { lastSeenAt: Timestamp.fromMillis(Date.now() + 365 * 86400000) }))
    await assertFails(updateDoc(doc(db, 'hotels/h1/devices/u1'), { lastSeenAt: 'tomorrow' }))
    await assertSucceeds(updateDoc(doc(db, 'hotels/h1/devices/u1'), { lastSeenAt: serverTimestamp() }))
  })

  it('metrics: the doc id is tied to the day and the writing device; counters are ints (M-2)', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(db, 'hotels/h1/metrics/2026-12-02__owner1'), { day: '2026-12-02', deviceId: 'u1', checkIns: 1 }, { merge: true }))
    await assertFails(setDoc(doc(db, 'hotels/h1/metrics/2026-12-01__u1'), { day: '2026-12-02', deviceId: 'u1', checkIns: 1 }, { merge: true }))
    await assertFails(setDoc(doc(db, 'hotels/h1/metrics/2026-12-02__u1'), { day: '2026-12-02', deviceId: 'u1', checkIns: 1.5 }, { merge: true }))
    await assertFails(setDoc(doc(db, 'hotels/h1/metrics/2026-12-02__u1'), { day: '2026-12-02', deviceId: 'u1', offlineMs: '9' }, { merge: true }))
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/metrics/2026-12-02__u1'), { day: '2026-12-02', deviceId: 'u1', checkIns: 1, checkInMsTotal: 42000 }, { merge: true }))
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/metrics/2026-12-02__u1'), { day: '2026-12-02', deviceId: 'u1', hotelNowOpens: 1 }, { merge: true }))
    // Another device can never merge into u1's doc, even claiming its own deviceId.
    const other = env.authenticatedContext('owner1').firestore()
    await assertFails(setDoc(doc(other, 'hotels/h1/metrics/2026-12-02__u1'), { day: '2026-12-02', deviceId: 'owner1', checkIns: 99 }, { merge: true }))
    await assertFails(deleteDoc(doc(db, 'hotels/h1/metrics/2026-12-02__u1')))
  })

  it('checklist: owner or founder device only, fixed keys, no delete (M-4)', async () => {
    const recep = env.authenticatedContext('u1').firestore()
    const owner = env.authenticatedContext('owner1').firestore()
    const item = { done: true, staffId: 's1', at: serverTimestamp() }
    await assertFails(setDoc(doc(recep, 'hotels/h1/checklist/exportTest'), item, { merge: true }))
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/checklist/exportTest'), item, { merge: true }))
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/checklist/exportTest'), { ...item, done: false }, { merge: true }))
    await assertFails(setDoc(doc(owner, 'hotels/h1/checklist/cheatSheet'), { ...item, extra: 1 }))
    await assertFails(setDoc(doc(owner, 'hotels/h1/checklist/cheatSheet'), { ...item, done: 'yes' }))
    await assertFails(setDoc(doc(owner, 'hotels/h1/checklist/cheatSheet'), { ...item, at: Timestamp.fromMillis(1) }))
    await assertFails(deleteDoc(doc(owner, 'hotels/h1/checklist/exportTest')))
    await assertFails(deleteDoc(doc(recep, 'hotels/h1/checklist/exportTest')))
    await assertSucceeds(getDoc(doc(recep, 'hotels/h1/checklist/exportTest')))
  })

  it('paperChecks: any enrolled device may create or update with valid fields, never delete (M-4)', async () => {
    const db = env.authenticatedContext('u1').firestore()
    const ref = doc(db, 'hotels/h1/paperChecks/2026-12-02')
    await assertSucceeds(setDoc(ref, paperCheck()))
    await assertSucceeds(setDoc(ref, paperCheck({ paperGuests: 6, note: 'recounted' })))
    await assertFails(setDoc(ref, paperCheck({ paperGuests: -1 })))
    await assertFails(setDoc(ref, paperCheck({ paperCashKobo: 10.5 })))
    await assertFails(setDoc(ref, paperCheck({ day: '2026-12-03' })))
    await assertFails(setDoc(ref, paperCheck({ extra: 1 })))
    await assertFails(setDoc(ref, paperCheck({ note: 'x'.repeat(501) })))
    await assertFails(setDoc(ref, paperCheck({ at: Timestamp.fromMillis(1) })))
    await assertFails(deleteDoc(ref))
    await assertFails(deleteDoc(doc(env.authenticatedContext('owner1').firestore(), 'hotels/h1/paperChecks/2026-12-02')))
    await assertFails(setDoc(doc(env.authenticatedContext('u2').firestore(), 'hotels/h1/paperChecks/2026-12-02'), paperCheck()))
  })

  it('practice hotels: no device may write devices or staff there (M-5)', async () => {
    for (const uid of ['u1', 'owner1']) {
      const db = env.authenticatedContext(uid).firestore()
      await assertFails(setDoc(doc(db, 'hotels/h1__practice1/devices/victim'), { uid: 'victim', role: 'owner' }))
      await assertFails(setDoc(doc(db, 'hotels/h1__practice1/staff/s9'), { name: 'x', role: 'owner' }))
    }
    // The real hotel's owner device can still manage real devices and staff.
    const owner = env.authenticatedContext('owner1').firestore()
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/staff/s9'), { name: 'x', role: 'reception' }))
  })

  it('practice hotels: a practice id of a practice id is never accessible (M-5)', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'hotels/h1__practice1/devices/u1'), { uid: 'u1', role: 'owner' })
    })
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(getDoc(doc(db, 'hotels/h1__practice1__practice1/rooms/p1')))
    await assertFails(setDoc(doc(db, 'hotels/h1__practice1__practice1/rooms/p1'), { number: '1', status: 'vacant_clean' }))
    // The ordinary practice hotel still works.
    await assertSucceeds(setDoc(doc(db, 'hotels/h1__practice1/rooms/p1'), { number: '1', status: 'vacant_clean' }))
  })
})

describe('onboarding rules (Plan 6)', () => {
  it('staff: an owner device creates a staff doc and flips active; a reception device cannot', async () => {
    const owner = env.authenticatedContext('owner1').firestore()
    const rec = env.authenticatedContext('u1').firestore()
    const staff = { name: 'Bola', role: 'manager', active: true, salt: 'ab', pinHash: 'cd' }
    await assertSucceeds(setDoc(doc(owner, 'hotels/h1/staff/s5'), staff))
    await assertSucceeds(updateDoc(doc(owner, 'hotels/h1/staff/s5'), { active: false }))
    await assertSucceeds(updateDoc(doc(owner, 'hotels/h1/staff/s5'), { active: true }))
    await assertFails(updateDoc(doc(rec, 'hotels/h1/staff/s5'), { active: false }))
    await assertFails(setDoc(doc(rec, 'hotels/h1/staff/s6'), staff))
  })

  it('rooms: a set() over an existing room changing only status is accepted (KNOWN: any enrolled device can do it, so the import screen must check the live room list first)', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertSucceeds(setDoc(doc(db, 'hotels/h1/rooms/r1'), {
      number: '101', floor: 1, typeId: 'std', status: 'vacant_clean', updatedAt: serverTimestamp(), updatedBy: 's1',
    }))
  })

  it('rooms: a set() over an existing room with a changed floor is refused', async () => {
    const db = env.authenticatedContext('u1').firestore()
    await assertFails(setDoc(doc(db, 'hotels/h1/rooms/r1'), {
      number: '101', floor: 9, typeId: 'std', status: 'vacant_clean', updatedAt: serverTimestamp(), updatedBy: 's1',
    }))
  })

  it('audit: a rooms_imported entry with entity room and an import id is accepted', async () => {
    const db = env.authenticatedContext('owner1').firestore()
    const entry = auditEntry({ action: 'rooms_imported', entity: 'room', entityId: 'imp1', deviceId: 'owner1', summary: { rooms: 2, types: 0 } })
    delete entry.bookingId
    await assertSucceeds(addDoc(collection(db, 'hotels/h1/audit'), entry))
  })
})
