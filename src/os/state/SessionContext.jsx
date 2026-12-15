import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut } from 'firebase/auth'
import {
  collectionGroup,
  query,
  where,
  getDocs,
  getDocsFromCache,
  terminate,
  clearIndexedDbPersistence,
} from 'firebase/firestore'
import { auth, db } from '../firebase/client'
import { checkStaffPin, readJson, writeJson } from './pinCheck'
import { practiceIdFor } from '../domain/practice'
import { seedPractice } from './practiceSeed'

export const IDLE_MS = 300000
const DEVICE_KEY = 'os.device'
const PRACTICE_GEN_KEY = 'os.practice.gen'

function readGen() {
  try {
    const n = Number.parseInt(localStorage.getItem(PRACTICE_GEN_KEY) || '1', 10)
    return Number.isFinite(n) && n > 0 ? n : 1
  } catch {
    return 1
  }
}

function writeGen(n) {
  try {
    localStorage.setItem(PRACTICE_GEN_KEY, String(n))
  } catch {
    // blocked storage: the generation then only lasts for this page load
  }
}

const SessionContext = createContext(null)

async function findDevice(uid) {
  const q = query(collectionGroup(db, 'devices'), where('uid', '==', uid))
  try {
    return { snap: await getDocs(q), networkError: false }
  } catch {
    try {
      return { snap: await getDocsFromCache(q), networkError: true }
    } catch {
      return { snap: { empty: true, docs: [] }, networkError: true }
    }
  }
}

async function wipeLocalData() {
  try {
    await terminate(db)
    await clearIndexedDbPersistence(db)
  } catch {
    // best effort: the revoked screen is shown regardless
  }
  writeJson(DEVICE_KEY, null)
}

export function SessionProvider({ children }) {
  const [state, setState] = useState({
    status: 'loading',
    hotelId: null,
    deviceRole: null,
    staff: null,
  })
  // Practice mode lives in memory only: lock, sign-out and reload all clear it.
  const [practiceGen, setPracticeGen] = useState(null)
  const statusRef = useRef('loading')
  statusRef.current = state.status

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      setPracticeGen(null)
      if (!user) {
        setState({ status: 'signedOut', hotelId: null, deviceRole: null, staff: null })
        return
      }
      setState((s) => ({ ...s, status: 'loading' }))
      const { snap, networkError } = await findDevice(user.uid)
      if (!snap.empty) {
        const d = snap.docs[0]
        const hotelId = d.ref.parent.parent.id
        const deviceRole = d.data().role
        writeJson(DEVICE_KEY, { uid: user.uid, hotelId, deviceRole })
        setState({ status: 'locked', hotelId, deviceRole, staff: null })
        return
      }
      const remembered = readJson(DEVICE_KEY)
      if (networkError && remembered?.uid === user.uid) {
        // Offline and nothing in the query cache: trust the last known device record.
        setState({ status: 'locked', hotelId: remembered.hotelId, deviceRole: remembered.deviceRole, staff: null })
        return
      }
      setState({ status: 'revoked', hotelId: null, deviceRole: null, staff: null })
      await wipeLocalData()
    })
  }, [])

  const lock = useCallback(() => {
    setPracticeGen(null)
    setState((s) => (s.status === 'ready' ? { ...s, status: 'locked', staff: null } : s))
  }, [])

  // Idle lock: any pointer or key event restarts the countdown.
  useEffect(() => {
    if (state.status !== 'ready') return undefined
    let timer
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(lock, IDLE_MS)
    }
    const events = ['pointerdown', 'pointermove', 'keydown']
    events.forEach((e) => window.addEventListener(e, arm))
    arm()
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, arm))
    }
  }, [state.status, lock])

  const signIn = useCallback(async (email, password) => {
    try {
      await signInWithEmailAndPassword(auth, email, password)
      return { ok: true }
    } catch {
      return { ok: false }
    }
  }, [])

  const signOut = useCallback(async () => {
    writeJson(DEVICE_KEY, null)
    await fbSignOut(auth)
  }, [])

  const switchStaff = useCallback(
    async (staffId, pin) => {
      const res = await checkStaffPin(state.hotelId, staffId, pin)
      if (res.ok) {
        setState((s) => ({ ...s, status: 'ready', staff: res.staff }))
        return { ok: true }
      }
      if (res.reason === 'locked') return { ok: false, reason: 'locked', remainingMs: res.remainingMs }
      return { ok: false, reason: 'wrong' }
    },
    [state.hotelId],
  )

  const realHotelId = state.hotelId
  const startPractice = useCallback(async () => {
    if (!realHotelId) return
    const gen = readGen()
    await seedPractice(realHotelId, practiceIdFor(realHotelId, gen))
    setPracticeGen(gen)
  }, [realHotelId])
  const endPractice = useCallback(() => setPracticeGen(null), [])
  const resetPractice = useCallback(async () => {
    if (!realHotelId) return
    const gen = readGen() + 1
    writeGen(gen)
    await seedPractice(realHotelId, practiceIdFor(realHotelId, gen))
    setPracticeGen(gen)
  }, [realHotelId])

  // While practising, hotelId is the sandbox id, so every hook and action uses it.
  const value = useMemo(
    () => ({
      ...state,
      hotelId: practiceGen && realHotelId ? practiceIdFor(realHotelId, practiceGen) : state.hotelId,
      realHotelId,
      practice: practiceGen !== null && !!realHotelId,
      startPractice,
      endPractice,
      resetPractice,
      signIn,
      switchStaff,
      lock,
      signOut,
    }),
    [state, practiceGen, realHotelId, startPractice, endPractice, resetPractice, signIn, switchStaff, lock, signOut],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
