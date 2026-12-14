import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], tracked: [], n: 0, create: null, failIndex: -1 }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({
  roomDoc: (hid, id) => ({ path: `hotels/${hid}/rooms/${id}`, id }),
  roomTypesCol: (hid) => ({ path: `hotels/${hid}/roomTypes` }),
  auditCol: (hid) => ({ path: `hotels/${hid}/audit` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
vi.mock('./stayActions', () => ({ createReservation: (...a) => h.create(...a) }))
vi.mock('firebase/firestore', () => ({
  doc: (col) => {
    h.n += 1
    return { path: `${col.path}/auto${h.n}`, id: `auto${h.n}` }
  },
  serverTimestamp: () => 'SERVER_TS',
  writeBatch: () => {
    const idx = h.batches.length
    const ops = []
    const batch = {
      ops,
      set: (ref, data) => ops.push({ path: ref.path, data }),
      commit: vi.fn(() => (h.failIndex === idx ? Promise.reject(new Error('denied')) : Promise.resolve())),
    }
    h.batches.push(batch)
    return batch
  },
}))

import { importRooms, importReservations } from './importActions'

const ctx = { staffId: 'own', deviceId: 'dev1' }
const row = (n, over = {}) => ({ line: n + 1, number: `R${n}`, floor: 1, typeName: 'Standard', rateKobo: 2500000, typeId: 'std', ...over })

beforeEach(() => {
  h.batches = []
  h.tracked = []
  h.n = 0
  h.failIndex = -1
  h.create = vi.fn(async () => ({ id: 'b', committed: Promise.resolve() }))
})

describe('importRooms', () => {
  it('writes the rooms and one audit entry with counts only, in one tracked batch', async () => {
    const res = await importRooms('h1', [row(1), row(2)], ctx)
    expect(res.created).toBe(2)
    expect(h.batches).toHaveLength(1)
    const ops = h.batches[0].ops
    expect(ops.map((o) => o.path)).toEqual(['hotels/h1/rooms/R1', 'hotels/h1/rooms/R2', 'hotels/h1/audit/auto2'])
    expect(ops[0].data).toMatchObject({ number: 'R1', floor: 1, typeId: 'std', status: 'vacant_clean', updatedBy: 'own' })
    expect(ops[2].data).toMatchObject({ action: 'rooms_imported', entity: 'room', summary: { rooms: 2, types: 0 }, staffId: 'own' })
    expect(h.tracked).toHaveLength(1)
    await expect(res.committed).resolves.toEqual({ savedRooms: 2, failedRooms: 0, savedTypes: 0, failedTypes: 0 })
  })
  it('creates each new room type once and points rooms at it', async () => {
    const rows = [
      row(1, { typeId: null, typeName: 'Suite', rateKobo: 5000000 }),
      row(2, { typeId: null, typeName: 'suite', rateKobo: 5000000 }),
    ]
    const res = await importRooms('h1', rows, ctx)
    await expect(res.committed).resolves.toEqual({ savedRooms: 2, failedRooms: 0, savedTypes: 1, failedTypes: 0 })
    // New types go in their own first batch; rooms follow in later batches.
    expect(h.batches).toHaveLength(2)
    expect(h.batches[0].ops.filter((o) => o.path.includes('/rooms/'))).toHaveLength(0)
    expect(h.batches[0].ops.at(-1).data.summary).toEqual({ rooms: 0, types: 1 })
    const ops = [...h.batches[0].ops, ...h.batches[1].ops]
    const typeOps = ops.filter((o) => o.path.includes('/roomTypes/'))
    expect(typeOps).toHaveLength(1)
    expect(typeOps[0].data).toMatchObject({ name: 'Suite', rateKobo: 5000000, capacity: 2, createdBy: 'own' })
    const typeId = typeOps[0].path.split('/').pop()
    const roomOps = ops.filter((o) => o.path.includes('/rooms/'))
    expect(roomOps.map((o) => o.data.typeId)).toEqual([typeId, typeId])
    expect(h.batches[1].ops.at(-1).data.summary).toEqual({ rooms: 2, types: 0 })
  })
  it('splits into batches of at most 400 operations and reports a partial failure honestly', async () => {
    const rows = Array.from({ length: 450 }, (_, i) => row(i))
    const res = await importRooms('h1', rows, ctx)
    expect(h.batches.length).toBeGreaterThan(1)
    for (const b of h.batches) expect(b.ops.length).toBeLessThanOrEqual(400)
    expect(h.batches.reduce((n, b) => n + b.ops.filter((o) => o.path.includes('/rooms/')).length, 0)).toBe(450)
    await expect(res.committed).resolves.toEqual({ savedRooms: 450, failedRooms: 0, savedTypes: 0, failedTypes: 0 })
  })
  it('reports rooms in a failed batch as failed, never as saved', async () => {
    const rows = Array.from({ length: 450 }, (_, i) => row(i))
    h.failIndex = 1
    const res = await importRooms('h1', rows, ctx)
    await expect(res.committed).resolves.toEqual({ savedRooms: 399, failedRooms: 51, savedTypes: 0, failedTypes: 0 })
  })
  it('writes no rooms at all when the new room types fail, and says so', async () => {
    h.failIndex = 0
    const rows = [row(1, { typeId: null, typeName: 'Suite', rateKobo: 5000000 }), row(2, { typeId: null, typeName: 'Suite', rateKobo: 5000000 })]
    const res = await importRooms('h1', rows, ctx)
    await expect(res.committed).resolves.toEqual({ savedRooms: 0, failedRooms: 2, savedTypes: 0, failedTypes: 1 })
    expect(h.batches).toHaveLength(1)
  })
  it('gives every chunk of one import the same import id in its audit entries', async () => {
    const res = await importRooms('h1', Array.from({ length: 450 }, (_, i) => row(i)), ctx)
    await res.committed
    const audits = h.batches.map((b) => b.ops.at(-1))
    expect(audits).toHaveLength(2)
    expect(audits[0].path).toMatch(/audit/)
    expect(audits[0].data.entityId).toBeTruthy()
    expect(audits[0].data.entityId).not.toBe('import')
    expect(audits[1].data.entityId).toBe(audits[0].data.entityId)
    expect(audits[0].data.entity).toBe('room')
  })
  it('writes nothing for no rows or missing args', async () => {
    await expect(importRooms('h1', [], ctx)).rejects.toMatchObject({ code: 'nothingToImport' })
    await expect(importRooms('h1', [row(1)], {})).rejects.toMatchObject({ code: 'missingArgs' })
    expect(h.batches).toHaveLength(0)
  })
  it('refuses more than the row limit', async () => {
    const rows = Array.from({ length: 501 }, (_, i) => row(i))
    await expect(importRooms('h1', rows, ctx)).rejects.toMatchObject({ code: 'tooManyRows' })
    expect(h.batches).toHaveLength(0)
  })
})

const res = (n) => ({
  line: n + 1, source: 'other', roomId: `10${n}`, roomTypeId: 'std', rateKobo: 100, arrival: '2026-12-20', departure: '2026-12-21',
  guest: { name: `G${n}`, phone: '2348012345678' },
})

describe('importReservations', () => {
  it('creates each reservation through the existing action, in order, without line numbers', async () => {
    const out = await importReservations('h1', [res(1), res(2)], ctx)
    expect(out.created).toBe(2)
    expect(out.failed).toEqual([])
    expect(h.create).toHaveBeenCalledTimes(2)
    const [c, input] = h.create.mock.calls[0]
    expect(c).toMatchObject({ hotelId: 'h1', staffId: 'own', deviceId: 'dev1' })
    expect(input).not.toHaveProperty('line')
    expect(input.keepGuestName).toBe(true)
    expect(input).toMatchObject({ roomId: '101', source: 'other', guest: { name: 'G1' } })
    await expect(out.committed).resolves.toEqual({ saved: 2, failed: 0 })
  })
  it('collects action refusals per line and carries on', async () => {
    h.create.mockImplementationOnce(async () => {
      throw Object.assign(new Error('roomNotFree'), { code: 'roomNotFree' })
    })
    const out = await importReservations('h1', [res(1), res(2)], ctx)
    expect(out.created).toBe(1)
    expect(out.failed).toEqual([{ line: 2, code: 'roomNotFree' }])
  })
  it('counts a rejected commit as failed, not saved', async () => {
    h.create.mockImplementationOnce(async () => ({ id: 'b', committed: Promise.reject(new Error('x')) }))
    const out = await importReservations('h1', [res(1), res(2)], ctx)
    await expect(out.committed).resolves.toEqual({ saved: 1, failed: 1 })
  })
  it('refuses missing args and more than the row limit before any write', async () => {
    await expect(importReservations('h1', [res(1)], {})).rejects.toMatchObject({ code: 'missingArgs' })
    await expect(importReservations('h1', Array.from({ length: 501 }, (_, i) => res(i)), ctx)).rejects.toMatchObject({ code: 'tooManyRows' })
    expect(h.create).not.toHaveBeenCalled()
  })
})
