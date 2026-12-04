import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ batches: [], nextId: 0, staffDocs: {}, roomDocs: {}, cacheMiss: new Set(), tracked: [] }))

vi.mock('../firebase/client', () => ({ db: { name: 'db' }, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../firebase/refs', () => ({
  roomDoc: (hotelId, roomId) => ({ kind: 'room', path: `hotels/${hotelId}/rooms/${roomId}`, id: roomId }),
  roomHistoryCol: (hotelId, roomId) => ({ kind: 'col', path: `hotels/${hotelId}/rooms/${roomId}/history` }),
  staffCol: (hotelId) => ({ kind: 'col', path: `hotels/${hotelId}/staff` }),
  auditCol: (hotelId) => ({ kind: 'col', path: `hotels/${hotelId}/audit` }),
}))
vi.mock('./useSyncStatus', () => ({
  trackWrite: (p) => {
    h.tracked.push(p)
    return p
  },
}))
vi.mock('firebase/firestore', () => ({
  doc: (col, id) => {
    const docId = id ?? `auto${++h.nextId}`
    return { path: `${col.path}/${docId}`, id: docId }
  },
  getDoc: vi.fn(async (ref) => {
    const d = h.staffDocs[ref.path] ?? h.roomDocs[ref.path]
    return { exists: () => !!d, data: () => d }
  }),
  getDocFromCache: vi.fn(async (ref) => {
    if (h.cacheMiss.has(ref.path)) throw Object.assign(new Error('not in cache'), { code: 'unavailable' })
    const d = h.roomDocs[ref.path]
    return { exists: () => !!d, data: () => d }
  }),
  serverTimestamp: () => 'SERVER_TS',
  writeBatch: () => {
    const ops = []
    const batch = {
      ops,
      update: (ref, data) => ops.push({ type: 'update', path: ref.path, data }),
      set: (ref, data) => ops.push({ type: 'set', path: ref.path, data }),
      commitPromise: null,
      commit: vi.fn(() => {
        batch.commitPromise = Promise.resolve()
        return batch.commitPromise
      }),
    }
    h.batches.push(batch)
    return batch
  },
  runTransaction: () => {
    throw new Error('transactions fail offline; do not use')
  },
}))

import { setRoomStatus, allowedTargets, roleAllows } from './roomActions'

beforeEach(() => {
  h.batches = []
  h.nextId = 0
  h.cacheMiss = new Set()
  h.tracked = []
  h.staffDocs = {
    'hotels/h1/staff/rec': { role: 'reception' },
    'hotels/h1/staff/mgr': { role: 'manager' },
  }
  h.roomDocs = { 'hotels/h1/rooms/101': { status: 'occupied' } }
})

describe('setRoomStatus', () => {
  it('rejects occupied -> vacant_clean and writes nothing', async () => {
    await expect(setRoomStatus('h1', '101', 'vacant_clean', 'mgr')).rejects.toMatchObject({ code: 'badTransition' })
    expect(h.batches).toHaveLength(0)
  })

  it('writes status and a history doc in one batch', async () => {
    await setRoomStatus('h1', '101', 'dirty', 'rec')
    expect(h.batches).toHaveLength(1)
    const [upd, hist] = h.batches[0].ops
    expect(upd).toEqual({
      type: 'update',
      path: 'hotels/h1/rooms/101',
      data: { status: 'dirty', updatedAt: 'SERVER_TS', updatedBy: 'rec' },
    })
    expect(hist.type).toBe('set')
    expect(hist.path).toMatch(/^hotels\/h1\/rooms\/101\/history\//)
    expect(hist.data).toEqual({
      from: 'occupied',
      to: 'dirty',
      staffId: 'rec',
      at: 'SERVER_TS',
      clientAt: expect.any(Number),
      deviceId: 'dev1',
    })
    expect(h.batches[0].commit).toHaveBeenCalledTimes(1)
  })

  it('adds one room_status audit op in the same batch', async () => {
    await setRoomStatus('h1', '101', 'dirty', 'rec')
    const audits = h.batches[0].ops.filter((o) => o.path.includes('/audit/'))
    expect(audits).toHaveLength(1)
    expect(audits[0].data).toMatchObject({
      action: 'room_status', entity: 'room', roomId: '101', staffId: 'rec', deviceId: 'dev1',
      summary: { from: 'occupied', to: 'dirty' },
    })
  })

  it('two concurrent calls from different staff produce two history docs', async () => {
    h.roomDocs['hotels/h1/rooms/101'] = { status: 'dirty' }
    await Promise.all([
      setRoomStatus('h1', '101', 'out_of_order', 'mgr', { from: 'dirty' }),
      setRoomStatus('h1', '101', 'cleaning', 'mgr2', { from: 'dirty', role: 'owner', deviceId: 'dev2' }),
    ])
    const history = h.batches.flatMap((b) => b.ops).filter((o) => o.path.includes('/history/'))
    expect(history).toHaveLength(2)
    expect(new Set(history.map((o) => o.path)).size).toBe(2)
    expect(history.map((o) => o.data.staffId).sort()).toEqual(['mgr', 'mgr2'])
  })

  it('denies a receptionist setting out_of_order', async () => {
    h.roomDocs['hotels/h1/rooms/101'] = { status: 'vacant_clean' }
    await expect(setRoomStatus('h1', '101', 'out_of_order', 'rec')).rejects.toMatchObject({ code: 'notAllowed' })
    expect(h.batches).toHaveLength(0)
  })

  it('denies an unknown staff member', async () => {
    await expect(setRoomStatus('h1', '101', 'dirty', 'ghost')).rejects.toMatchObject({ code: 'notAllowed' })
  })

  it('uses the caller supplied from and role without reading', async () => {
    await setRoomStatus('h1', '101', 'vacant_clean', 'rec', { from: 'cleaning', role: 'reception' })
    expect(h.batches[0].ops[1].data).toMatchObject({ from: 'cleaning', to: 'vacant_clean' })
  })
})

describe('setRoomStatus hardening', () => {
  it('stamps history with clientAt from the device clock and at from the server', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1764230400000)
    await setRoomStatus('h1', '101', 'dirty', 'rec')
    const hist = h.batches[0].ops[1].data
    expect(hist.clientAt).toBe(1764230400000)
    expect(hist.at).toBe('SERVER_TS')
    Date.now.mockRestore()
  })

  it('wraps the commit in trackWrite so the sync status counts it', async () => {
    await setRoomStatus('h1', '101', 'dirty', 'rec')
    expect(h.tracked).toHaveLength(1)
    expect(h.tracked[0]).toBe(h.batches[0].commitPromise)
  })

  it('with opts.from, still throws noRoom when the cache knows the room is gone', async () => {
    await expect(
      setRoomStatus('h1', 'gone', 'dirty', 'rec', { from: 'occupied', role: 'reception' }),
    ).rejects.toMatchObject({ code: 'noRoom' })
    expect(h.batches).toHaveLength(0)
  })

  it('with opts.from, a cache miss (could not check) does not block the write', async () => {
    h.cacheMiss.add('hotels/h1/rooms/102')
    await setRoomStatus('h1', '102', 'dirty', 'rec', { from: 'occupied', role: 'reception' })
    expect(h.batches).toHaveLength(1)
  })
})

describe('role rules', () => {
  it('reception may target dirty, cleaning and vacant_clean only', () => {
    expect(roleAllows('reception', 'dirty')).toBe(true)
    expect(roleAllows('reception', 'cleaning')).toBe(true)
    expect(roleAllows('reception', 'vacant_clean')).toBe(true)
    expect(roleAllows('reception', 'out_of_order')).toBe(false)
    expect(roleAllows('reception', 'occupied')).toBe(false)
    expect(roleAllows('reception', 'inspected')).toBe(false)
    expect(roleAllows('manager', 'out_of_order')).toBe(true)
    expect(roleAllows('founder', 'out_of_order')).toBe(true)
    expect(roleAllows(undefined, 'dirty')).toBe(false)
  })

  it('allowedTargets combines transitions and role', () => {
    expect(allowedTargets('reception', 'vacant_clean')).toEqual([])
    expect(allowedTargets('manager', 'vacant_clean')).toEqual(['occupied', 'out_of_order'])
    expect(allowedTargets('reception', 'occupied')).toEqual(['dirty'])
    expect(allowedTargets('reception', 'cleaning')).toEqual(['vacant_clean'])
  })

  it('reception can run the cleaning cycle dirty -> cleaning -> vacant_clean', () => {
    expect(allowedTargets('reception', 'dirty')).toEqual(['cleaning'])
    expect(allowedTargets('reception', 'cleaning')).toEqual(['vacant_clean'])
    expect(allowedTargets('reception', 'out_of_order')).toEqual(['dirty'])
  })
})

describe('reception cleaning cycle writes', () => {
  it('reception can set dirty -> cleaning', async () => {
    h.roomDocs['hotels/h1/rooms/101'] = { status: 'dirty' }
    await setRoomStatus('h1', '101', 'cleaning', 'rec')
    expect(h.batches[0].ops[1].data).toMatchObject({ from: 'dirty', to: 'cleaning', staffId: 'rec' })
  })

  it('reception can set cleaning -> vacant_clean', async () => {
    h.roomDocs['hotels/h1/rooms/101'] = { status: 'cleaning' }
    await setRoomStatus('h1', '101', 'vacant_clean', 'rec')
    expect(h.batches[0].ops[1].data).toMatchObject({ from: 'cleaning', to: 'vacant_clean', staffId: 'rec' })
  })

  it('reception still cannot set dirty -> out_of_order', async () => {
    h.roomDocs['hotels/h1/rooms/101'] = { status: 'dirty' }
    await expect(setRoomStatus('h1', '101', 'out_of_order', 'rec')).rejects.toMatchObject({ code: 'notAllowed' })
    expect(h.batches).toHaveLength(0)
  })
})

describe('reception on an out_of_order room (write level)', () => {
  beforeEach(() => {
    h.roomDocs['hotels/h1/rooms/101'] = { status: 'out_of_order' }
  })

  it('can set out_of_order -> dirty', async () => {
    await setRoomStatus('h1', '101', 'dirty', 'rec')
    expect(h.batches).toHaveLength(1)
    expect(h.batches[0].ops[0].data).toMatchObject({ status: 'dirty', updatedBy: 'rec' })
    expect(h.batches[0].ops[1].data).toMatchObject({ from: 'out_of_order', to: 'dirty', staffId: 'rec' })
  })

  it.each(['vacant_clean', 'occupied', 'cleaning', 'inspected', 'out_of_order'])(
    'cannot set out_of_order -> %s and writes nothing',
    async (target) => {
      await expect(setRoomStatus('h1', '101', target, 'rec')).rejects.toBeInstanceOf(Error)
      await expect(setRoomStatus('h1', '101', target, 'rec')).rejects.toMatchObject({
        code: expect.stringMatching(/^(badTransition|notAllowed)$/),
      })
      expect(h.batches).toHaveLength(0)
    },
  )
})
