import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], practiceRooms: [], realRooms: [], realTypes: [], tracked: [] }))

vi.mock('../firebase/client', () => ({ db: {} }))
vi.mock('../firebase/refs', () => ({
  hotelDoc: (id) => ({ path: `hotels/${id}` }),
  roomsCol: (id) => ({ path: `hotels/${id}/rooms` }),
  roomTypesCol: (id) => ({ path: `hotels/${id}/roomTypes` }),
  roomDoc: (id, rid) => ({ path: `hotels/${id}/rooms/${rid}` }),
}))
vi.mock('./useSyncStatus', () => ({ trackWrite: (p) => (h.tracked.push(p), p) }))
const mkDocs = (list) => ({ empty: list.length === 0, docs: list.map(([id, data]) => ({ id, data: () => data })) })
vi.mock('firebase/firestore', () => ({
  doc: (col, id) => ({ path: `${col.path}/${id}` }),
  getDoc: vi.fn(async () => ({ exists: () => true, data: () => ({ name: 'Real Hotel', settings: { x: 1 } }) })),
  getDocs: vi.fn(async (col) => {
    if (col.path === 'hotels/h1__practice1/rooms') return mkDocs(h.practiceRooms)
    if (col.path === 'hotels/h1/rooms') return mkDocs(h.realRooms)
    if (col.path === 'hotels/h1/roomTypes') return mkDocs(h.realTypes)
    return mkDocs([])
  }),
  writeBatch: () => {
    const ops = []
    const batch = { ops, set: (ref, data) => ops.push({ path: ref.path, data }), commit: vi.fn(() => Promise.resolve()) }
    h.batches.push(batch)
    return batch
  },
}))

import { seedPractice } from './practiceSeed'

beforeEach(() => {
  h.batches = []
  h.tracked = []
  h.practiceRooms = []
  h.realTypes = [['std', { name: 'Standard', rateKobo: 2500000 }]]
  h.realRooms = Array.from({ length: 12 }, (_, i) => [`r${i}`, { number: String(100 + i), floor: 1, typeId: 'std', status: 'occupied' }])
})

describe('seedPractice', () => {
  it('writes the hotel doc, types and up to 10 clean rooms under the practice id only', async () => {
    await seedPractice('h1', 'h1__practice1')
    expect(h.batches).toHaveLength(1)
    const ops = h.batches[0].ops
    expect(ops.every((o) => o.path.startsWith('hotels/h1__practice1'))).toBe(true)
    expect(ops.find((o) => o.path === 'hotels/h1__practice1').data).toEqual({ name: 'Real Hotel', settings: { x: 1 }, practice: true })
    expect(ops.filter((o) => o.path.includes('/rooms/'))).toHaveLength(10)
    expect(ops.filter((o) => o.path.includes('/rooms/')).every((o) => o.data.status === 'vacant_clean')).toBe(true)
    expect(ops.some((o) => o.path.includes('/roomTypes/std'))).toBe(true)
    expect(h.tracked).toHaveLength(1)
  })

  it('is idempotent: a second call with rooms present writes nothing', async () => {
    h.practiceRooms = [['r0', { number: '100' }]]
    await seedPractice('h1', 'h1__practice1')
    expect(h.batches).toHaveLength(0)
  })
})
