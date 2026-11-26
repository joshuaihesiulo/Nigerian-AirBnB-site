import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut } from 'firebase/auth'
import {
  collectionGroup,
  query,
  where,
  getDocs,
  getDocsFromCache,
  doc,
  getDoc,
  terminate,
  clearIndexedDbPersistence,
} from 'firebase/firestore'
import { auth, db } from '../firebase/client'
import { staffCol } from '../firebase/refs'
import { verifyPin, lockoutState, registerFailure } from '../domain/pin'

export const IDLE_MS = 300000
const ATTEMPTS_KEY = 'os.pin.attempts'
const DEVICE_KEY = 'os.device'

const SessionContext = createContext(null)

const readJson = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
const writeJson = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage unavailable: lockout then only lasts for this page load
  }
}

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
  const statusRef = useRef('loading')
  statusRef.current = state.status

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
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
      const now = Date.now()
      const attempts = readJson(ATTEMPTS_KEY)
      const lock0 = lockoutState(attempts, now)
      if (lock0.locked) return { ok: false, reason: 'locked', remainingMs: lock0.remainingMs }

      let data = null
      try {
        const snap = await getDoc(doc(staffCol(state.hotelId), staffId))
        data = snap.exists() ? snap.data() : null
      } catch {
        data = null
      }
      const good = data ? await verifyPin(pin, data.salt, data.pinHash) : false
      if (good) {
        writeJson(ATTEMPTS_KEY, null)
        setState((s) => ({
          ...s,
          status: 'ready',
          staff: { id: staffId, name: data.name, role: data.role },
        }))
        return { ok: true }
      }
      const next = registerFailure(attempts, now)
      writeJson(ATTEMPTS_KEY, next)
      const after = lockoutState(next, now)
      if (after.locked) return { ok: false, reason: 'locked', remainingMs: after.remainingMs }
      return { ok: false, reason: 'wrong' }
    },
    [state.hotelId],
  )

  const value = useMemo(
    () => ({ ...state, signIn, switchStaff, lock, signOut }),
    [state, signIn, switchStaff, lock, signOut],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
