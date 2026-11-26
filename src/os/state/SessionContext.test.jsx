import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import { hashPin } from '../domain/pin'

const h = vi.hoisted(() => ({
  authCb: null,
  deviceDocs: [],
  staffDocs: {},
  terminate: vi.fn(async () => {}),
  clear: vi.fn(async () => {}),
}))

vi.mock('../firebase/client', () => ({ auth: { name: 'auth' }, db: { name: 'db' } }))
vi.mock('../firebase/refs', () => ({ staffCol: (hotelId) => ({ kind: 'staffCol', hotelId }) }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a, cb) => {
    h.authCb = cb
    return () => {}
  },
  signInWithEmailAndPassword: vi.fn(async () => ({})),
  signOut: vi.fn(async () => {
    h.authCb?.(null)
  }),
}))
vi.mock('firebase/firestore', () => ({
  collectionGroup: (_db, name) => ({ name }),
  query: (...a) => a,
  where: (...a) => a,
  getDocs: vi.fn(async () => ({ empty: h.deviceDocs.length === 0, docs: h.deviceDocs })),
  getDocsFromCache: vi.fn(async () => ({ empty: true, docs: [] })),
  doc: (col, id) => ({ col, id }),
  getDoc: vi.fn(async (ref) => {
    const d = h.staffDocs[ref.id]
    return { exists: () => !!d, id: ref.id, data: () => d }
  }),
  terminate: (...a) => h.terminate(...a),
  clearIndexedDbPersistence: (...a) => h.clear(...a),
}))

import { SessionProvider, useSession, IDLE_MS } from './SessionContext'

let session
function Probe() {
  session = useSession()
  return <div data-testid="status">{session.status}</div>
}

const device = (hotelId, role = 'reception') => ({
  ref: { parent: { parent: { id: hotelId } } },
  data: () => ({ uid: 'u1', role }),
})

async function setup(docs) {
  h.deviceDocs = docs
  render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  )
  await act(async () => {
    await h.authCb?.({ uid: 'u1' })
  })
}

beforeEach(async () => {
  localStorage.clear()
  h.terminate.mockClear()
  h.clear.mockClear()
  const salt = 'abcd'
  h.staffDocs = {
    s1: { name: 'Ada', role: 'reception', salt, pinHash: await hashPin('3333', salt) },
  }
})
afterEach(() => vi.useRealTimers())

describe('SessionProvider', () => {
  it('is signedOut when there is no auth user', async () => {
    render(
      <SessionProvider>
        <Probe />
      </SessionProvider>,
    )
    await act(async () => {
      await h.authCb(null)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut')
  })

  it('reads hotelId and role from the device record and starts locked', async () => {
    await setup([device('h1', 'manager')])
    expect(session.status).toBe('locked')
    expect(session.hotelId).toBe('h1')
    expect(session.deviceRole).toBe('manager')
    expect(session.staff).toBeNull()
  })

  it('correct PIN reaches ready with that staff role', async () => {
    await setup([device('h1')])
    let r
    await act(async () => {
      r = await session.switchStaff('s1', '3333')
    })
    expect(r.ok).toBe(true)
    expect(session.status).toBe('ready')
    expect(session.staff).toEqual({ id: 's1', name: 'Ada', role: 'reception' })
  })

  it('wrong PIN is rejected and status stays locked', async () => {
    await setup([device('h1')])
    let r
    await act(async () => {
      r = await session.switchStaff('s1', '0000')
    })
    expect(r).toMatchObject({ ok: false, reason: 'wrong' })
    expect(session.status).toBe('locked')
  })

  it('five wrong PINs lock out, and a correct PIN is rejected until lockedUntil', async () => {
    await setup([device('h1')])
    let r
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        r = await session.switchStaff('s1', '0000')
      })
    }
    expect(r).toMatchObject({ ok: false, reason: 'locked' })
    const saved = JSON.parse(localStorage.getItem('os.pin.attempts'))
    expect(saved.lockedUntil).toBeGreaterThan(Date.now())
    await act(async () => {
      r = await session.switchStaff('s1', '3333')
    })
    expect(r).toMatchObject({ ok: false, reason: 'locked' })
    expect(session.status).toBe('locked')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(saved.lockedUntil + 1)
    await act(async () => {
      r = await session.switchStaff('s1', '3333')
    })
    expect(r.ok).toBe(true)
  })

  it('locks after IDLE_MS without activity, and activity resets the timer', async () => {
    await setup([device('h1')])
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await act(async () => {
      await session.switchStaff('s1', '3333')
    })
    expect(session.status).toBe('ready')
    act(() => {
      vi.advanceTimersByTime(IDLE_MS - 1000)
    })
    expect(session.status).toBe('ready')
    act(() => {
      window.dispatchEvent(new Event('pointerdown'))
    })
    act(() => {
      vi.advanceTimersByTime(IDLE_MS - 1000)
    })
    expect(session.status).toBe('ready')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(session.status).toBe('locked')
    expect(session.staff).toBeNull()
  })

  it('a missing devices doc sets revoked and clears the cache after terminate', async () => {
    await setup([])
    expect(session.status).toBe('revoked')
    await waitFor(() => expect(h.clear).toHaveBeenCalled())
    expect(h.terminate).toHaveBeenCalled()
    expect(h.terminate.mock.invocationCallOrder[0]).toBeLessThan(h.clear.mock.invocationCallOrder[0])
  })
})
