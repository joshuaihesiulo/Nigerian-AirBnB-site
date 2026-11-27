import { useState } from 'react'
import { addDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { roomDoc, roomTypesCol } from '../firebase/refs'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useRoomTypes } from '../state/useRoomTypes'
import { isManagerRole } from '../domain/roles'
import { formatNaira, nairaToKobo } from '../domain/money'
import { t } from '../i18n/t'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'
const submit =
  'min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 sm:w-auto'
const ROOM_NUMBER = /^[A-Za-z0-9-]{1,10}$/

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
  const [error, setError] = useState(null)
  const [ok, setOk] = useState(null)

  function onSubmit(e) {
    e.preventDefault()
    setOk(null)
    const n = name.trim()
    const r = Number(rate)
    const c = Number(capacity)
    if (!n) return setError(t('setup.err.typeName'))
    if (rate.trim() === '' || !Number.isFinite(r) || r < 0) return setError(t('setup.err.rate'))
    if (!Number.isInteger(c) || c < 1) return setError(t('setup.err.capacity'))
    setError(null)
    // Not awaited: offline the write is queued and the sync bar reports it.
    addDoc(roomTypesCol(hotelId), {
      name: n,
      rateKobo: nairaToKobo(r),
      capacity: c,
      createdAt: serverTimestamp(),
      createdBy: staffId,
    }).catch(() => setError(t('setup.err.save')))
    setName('')
    setRate('')
    setOk(t('setup.saved'))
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

function RoomForm({ hotelId, staffId, types, rooms }) {
  const [number, setNumber] = useState('')
  const [floor, setFloor] = useState('')
  const [typeId, setTypeId] = useState('')
  const [error, setError] = useState(null)
  const [ok, setOk] = useState(null)

  function onSubmit(e) {
    e.preventDefault()
    setOk(null)
    const num = number.trim()
    const fl = Number(floor)
    if (!ROOM_NUMBER.test(num)) return setError(t('setup.err.number'))
    if (rooms.some((r) => String(r.number).toLowerCase() === num.toLowerCase())) {
      return setError(t('setup.err.duplicate', { number: num }))
    }
    if (floor.trim() === '' || !Number.isInteger(fl)) return setError(t('setup.err.floor'))
    if (!types.some((ty) => ty.id === typeId)) return setError(t('setup.err.type'))
    setError(null)
    // The room number is the doc id (as in the seed script), so two devices adding
    // the same room offline end up with one room, not two.
    setDoc(roomDoc(hotelId, num), {
      number: num,
      floor: fl,
      typeId,
      status: 'vacant_clean',
      updatedAt: serverTimestamp(),
      updatedBy: staffId,
    }).catch(() => setError(t('setup.err.save')))
    setNumber('')
    setOk(t('setup.saved'))
  }

  return (
    <section aria-labelledby="setup-rooms" className="rounded-xl border border-gray-200 p-4">
      <h2 id="setup-rooms" className="text-lg font-semibold text-gray-900">
        {t('setup.rooms')}
      </h2>
      <p className="mt-1 text-sm text-gray-700">{t('setup.roomCount', { count: rooms.length })}</p>
      <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-3 sm:grid-cols-3">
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
      </form>
    </section>
  )
}

export function SetupRooms() {
  const { hotelId, staff } = useSession()
  const allowed = isManagerRole(staff?.role)
  const { rooms } = useRooms(allowed ? hotelId : null)
  const { types } = useRoomTypes(allowed ? hotelId : null)

  return (
    <section className="space-y-4 px-4 py-4" aria-labelledby="setup-title">
      <h1 id="setup-title" className="text-2xl font-semibold text-gray-900">
        {t('setup.title')}
      </h1>
      {allowed ? (
        <>
          <TypeForm hotelId={hotelId} staffId={staff.id} types={types} />
          <RoomForm hotelId={hotelId} staffId={staff.id} types={types} rooms={rooms} />
        </>
      ) : (
        <p className="text-sm text-gray-700">{t('setup.notAllowed')}</p>
      )}
    </section>
  )
}
