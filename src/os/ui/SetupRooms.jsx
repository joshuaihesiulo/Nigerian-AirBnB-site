import { useEffect, useRef, useState } from 'react'
import { addDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { roomDoc, roomTypesCol } from '../firebase/refs'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useRoomTypes } from '../state/useRoomTypes'
import { trackWrite } from '../state/useSyncStatus'
import { isManagerRole } from '../domain/roles'
import { formatNaira, nairaToKobo } from '../domain/money'
import { t } from '../i18n/t'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'
const submit =
  'min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400 sm:w-auto'
const ROOM_NUMBER = /^[A-Za-z0-9-]{1,10}$/

// Shows "Saved on this phone" as soon as a write is queued, and the saved message
// only when the server confirms it. Only the latest write updates the message.
function useWriteMessage() {
  const [error, setError] = useState(null)
  const [ok, setOk] = useState(null)
  const latest = useRef(0)

  function start(promise) {
    const id = ++latest.current
    setError(null)
    setOk(t('sync.savedOnPhone'))
    trackWrite(promise).then(
      () => {
        if (id === latest.current) setOk(t('setup.saved'))
      },
      () => {
        if (id !== latest.current) return
        setOk(null)
        setError(t('setup.err.save'))
      },
    )
  }
  function fail(message) {
    latest.current += 1
    setOk(null)
    setError(message)
  }
  return { error, ok, start, fail }
}

function Message({ error, ok }) {
  if (error) {
    return (
      <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
        {error}
      </p>
    )
  }
  return (
    <p aria-live="polite" className="min-h-[1.25rem] text-sm text-gray-700">
      {ok}
    </p>
  )
}

function TypeForm({ hotelId, staffId, types }) {
  const [name, setName] = useState('')
  const [rate, setRate] = useState('')
  const [capacity, setCapacity] = useState('2')
  const { error, ok, start, fail } = useWriteMessage()

  function onSubmit(e) {
    e.preventDefault()
    const n = name.trim()
    const r = Number(rate)
    const c = Number(capacity)
    if (!n) return fail(t('setup.err.typeName'))
    if (types.some((ty) => String(ty.name).trim().toLowerCase() === n.toLowerCase())) {
      return fail(t('setup.err.typeDuplicate', { name: n }))
    }
    if (rate.trim() === '' || !Number.isFinite(r) || r < 0) return fail(t('setup.err.rate'))
    if (!Number.isInteger(c) || c < 1) return fail(t('setup.err.capacity'))
    // Not awaited: offline the write is queued and the sync bar reports it.
    start(
      addDoc(roomTypesCol(hotelId), {
        name: n,
        rateKobo: nairaToKobo(r),
        capacity: c,
        createdAt: serverTimestamp(),
        createdBy: staffId,
      }),
    )
    setName('')
    setRate('')
  }

  return (
    <section aria-labelledby="setup-types" className="rounded-xl border border-gray-200 p-4">
      <h2 id="setup-types" className="text-lg font-semibold text-gray-900">
        {t('setup.types')}
      </h2>
      {types.length === 0 ? (
        <p className="mt-2 text-sm text-gray-700">{t('setup.noTypes')}</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm text-gray-800">
          {types.map((ty) => (
            <li key={ty.id}>
              {t('setup.typeLine', { name: ty.name, rate: formatNaira(ty.rateKobo ?? 0), capacity: ty.capacity })}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <label htmlFor="type-name" className={label}>
            {t('setup.typeName')}
          </label>
          <input id="type-name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="type-rate" className={label}>
            {t('setup.rate')}
          </label>
          <input
            id="type-rate"
            type="number"
            inputMode="decimal"
            min="0"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="type-capacity" className={label}>
            {t('setup.capacity')}
          </label>
          <input
            id="type-capacity"
            type="number"
            inputMode="numeric"
            min="1"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            className={field}
          />
        </div>
        <div className="sm:col-span-3">
          <Message error={error} ok={ok} />
        </div>
        <div className="sm:col-span-3">
          <button type="submit" className={submit}>
            {t('setup.addType')}
          </button>
        </div>
      </form>
    </section>
  )
}

function RoomForm({ hotelId, staffId, types, rooms, ready }) {
  const [number, setNumber] = useState('')
  const [floor, setFloor] = useState('')
  const [typeId, setTypeId] = useState('')
  const { error, ok, start, fail } = useWriteMessage()

  function onSubmit(e) {
    e.preventDefault()
    // Only check duplicates against a list the server has confirmed: a setDoc over
    // an existing room would overwrite its status.
    if (!ready) return
    const num = number.trim().toUpperCase()
    const fl = Number(floor)
    if (!ROOM_NUMBER.test(num)) return fail(t('setup.err.number'))
    if (rooms.some((r) => String(r.id).toUpperCase() === num || String(r.number).toUpperCase() === num)) {
      return fail(t('setup.err.duplicate', { number: num }))
    }
    if (floor.trim() === '' || !Number.isInteger(fl)) return fail(t('setup.err.floor'))
    if (!types.some((ty) => ty.id === typeId)) return fail(t('setup.err.type'))
    // The upper-case room number is the doc id (as in the seed script), so two
    // devices adding the same room end up with one room, not two.
    start(
      setDoc(roomDoc(hotelId, num), {
        number: num,
        floor: fl,
        typeId,
        status: 'vacant_clean',
        updatedAt: serverTimestamp(),
        updatedBy: staffId,
      }),
    )
    setNumber('')
  }

  return (
    <section aria-labelledby="setup-rooms" className="rounded-xl border border-gray-200 p-4">
      <h2 id="setup-rooms" className="text-lg font-semibold text-gray-900">
        {t('setup.rooms')}
      </h2>
      <p className="mt-1 text-sm text-gray-700">{t('setup.roomCount', { count: rooms.length })}</p>
      {!ready && <p className="mt-2 text-sm text-gray-700">{t('setup.waitServer')}</p>}
      <form onSubmit={onSubmit} noValidate>
        <fieldset disabled={!ready} className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="room-number" className={label}>
              {t('setup.number')}
            </label>
            <input id="room-number" value={number} onChange={(e) => setNumber(e.target.value)} className={field} />
          </div>
          <div>
            <label htmlFor="room-floor" className={label}>
              {t('setup.floor')}
            </label>
            <input
              id="room-floor"
              type="number"
              inputMode="numeric"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="room-type" className={label}>
              {t('setup.type')}
            </label>
            <select id="room-type" value={typeId} onChange={(e) => setTypeId(e.target.value)} className={field}>
              <option value="">{t('setup.chooseType')}</option>
              {types.map((ty) => (
                <option key={ty.id} value={ty.id}>
                  {ty.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <Message error={error} ok={ok} />
          </div>
          <div className="sm:col-span-3">
            <button type="submit" className={submit}>
              {t('setup.addRoom')}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}

export function SetupRooms() {
  const { hotelId, staff } = useSession()
  const allowed = isManagerRole(staff?.role)
  const { rooms, loading: roomsLoading, fromCache } = useRooms(allowed ? hotelId : null)
  // Once the server has confirmed the room list for this hotel, stay ready through a
  // brief connection drop: the cached list is complete, so the duplicate check still holds.
  const serverNow = !roomsLoading && fromCache === false
  const [confirmedFor, setConfirmedFor] = useState(null)
  useEffect(() => {
    if (serverNow && hotelId) setConfirmedFor(hotelId)
  }, [serverNow, hotelId])
  const roomsReady = serverNow || (hotelId != null && confirmedFor === hotelId)
  const { types } = useRoomTypes(allowed ? hotelId : null)

  return (
    <section className="space-y-4 px-4 py-4" aria-labelledby="setup-title">
      <h1 id="setup-title" className="text-2xl font-semibold text-gray-900">
        {t('setup.title')}
      </h1>
      {allowed ? (
        <>
          <TypeForm hotelId={hotelId} staffId={staff.id} types={types} />
          <RoomForm hotelId={hotelId} staffId={staff.id} types={types} rooms={rooms} ready={roomsReady} />
        </>
      ) : (
        <p className="text-sm text-gray-700">{t('setup.notAllowed')}</p>
      )}
    </section>
  )
}
