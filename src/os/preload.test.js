import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({
  user: undefined,
  authCb: null,
  devices: { empty: true, docs: [] },
  getDocsFails: false,
  snapCb: null,
  snapErr: null,
  unsubRooms: null,
  roomsPath: null,
}))

vi.mock('./firebase/client', () => ({ auth: { name: 'auth' }, db: { name: 'db' } }))
vi.mock('./firebase/refs', () => ({ roomsCol: (hotelId) => ({ path: `hotels/${hotelId}/rooms` }) }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (auth, cb) => {
    h.authCb = cb
    if (h.user !== undefined) queueMicrotask(() => cb(h.user))
    return () => {}
  },
}))
vi.mock('firebase/firestore', () => ({
  collectionGroup: () => ({}),
  query: () => ({}),
  where: () => ({}),
  getDocs: vi.fn(async () => {
    if (h.getDocsFails) throw new Error('offline')
    return h.devices
  }),
  getDocsFromCache: vi.fn(async () => {
    throw new Error('no cache')
  }),
  onSnapshot: (ref, next, err) => {
    h.roomsPath = ref.path
    h.snapCb = next
    h.snapErr = err
    h.unsubRooms = vi.fn()
    return h.unsubRooms
  },
}))

import { waitUntilReady } from './preload'

const deviceIn = (hotelId) => ({ empty: false, docs: [{ ref: { parent: { parent: { id: hotelId } } } }] })

async function settle(p) {
  let done = false
  p.then(() => (done = true))
  for (let i = 0; i < 20; i++) await Promise.resolve()
  return done
}

beforeEach(() => {
  vi.useFakeTimers()
  h.user = undefined
  h.authCb = null
  h.devices = { empty: true, docs: [] }
  h.getDocsFails = false
  h.snapCb = null
  h.roomsPath = null
  localStorage.clear()
})

afterEach(() => vi.useRealTimers())

describe('waitUntilReady', () => {
  it('waits for the auth state, then resolves for a signed-out device', async () => {
    const p = waitUntilReady()
    expect(await settle(p)).toBe(false)
    h.authCb(null)
    expect(await settle(p)).toBe(true)
  })

  it('for a signed-in device waits for the first rooms snapshot', async () => {
    h.user = { uid: 'u1' }
    h.devices = deviceIn('h1')
    const p = waitUntilReady()
    expect(await settle(p)).toBe(false)
    expect(h.roomsPath).toBe('hotels/h1/rooms')
    h.snapCb({ metadata: { fromCache: true } })
    expect(await settle(p)).toBe(true)
    expect(h.unsubRooms).toHaveBeenCalled()
  })

  it('offline: uses the remembered device and resolves on a cached snapshot', async () => {
    h.user = { uid: 'u1' }
    h.getDocsFails = true
    localStorage.setItem('os.device', JSON.stringify({ uid: 'u1', hotelId: 'h9', deviceRole: 'reception' }))
    const p = waitUntilReady()
    await settle(p)
    expect(h.roomsPath).toBe('hotels/h9/rooms')
    h.snapCb({ metadata: { fromCache: true } })
    expect(await settle(p)).toBe(true)
  })

  it('a rooms listener error still resolves', async () => {
    h.user = { uid: 'u1' }
    h.devices = deviceIn('h1')
    const p = waitUntilReady()
    await settle(p)
    h.snapErr(new Error('permission-denied'))
    expect(await settle(p)).toBe(true)
  })

  it('signed in with no known hotel resolves without listening to rooms', async () => {
    h.user = { uid: 'u1' }
    const p = waitUntilReady()
    expect(await settle(p)).toBe(true)
    expect(h.roomsPath).toBeNull()
  })

  it('never waits longer than the cap when the network is stuck', async () => {
    h.user = { uid: 'u1' }
    h.devices = deviceIn('h1')
    const p = waitUntilReady({ timeoutMs: 8000 })
    await settle(p)
    vi.advanceTimersByTime(7999)
    expect(await settle(p)).toBe(false)
    vi.advanceTimersByTime(1)
    expect(await settle(p)).toBe(true)
  })
})
