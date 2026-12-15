import { useEffect, useMemo, useState } from 'react'
import { useSession } from '../state/SessionContext'
import { useBookings } from '../state/useBookings'
import { useRooms } from '../state/useRooms'
import { useHotel } from '../state/useHotel'
import { readGuests } from '../state/exportActions'
import { isManagerRole } from '../domain/roles'
import { addDays, lagosToday } from '../domain/dates'
import { t } from '../i18n/t'

const field =
  'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const NOT_ARRIVED = ['cancelled', 'no_show']
const td = 'border border-gray-300 px-2 py-1'

function GuestTable({ hotelId }) {
  const { bookings } = useBookings(hotelId)
  const { rooms } = useRooms(hotelId)
  const { settings } = useHotel(hotelId)
  const [guests, setGuests] = useState([])
  const [error, setError] = useState(false)
  const [from, setFrom] = useState(() => addDays(lagosToday(), -7))
  const [to, setTo] = useState(() => lagosToday())

  useEffect(() => {
    let live = true
    readGuests(hotelId).then(
      (g) => live && setGuests(g),
      () => live && setError(true),
    )
    return () => {
      live = false
    }
  }, [hotelId])

  const fields = settings?.registrationFields ?? []
  const guestById = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests])
  const numberById = useMemo(() => new Map(rooms.map((r) => [r.id, r.number ?? r.id])), [rooms])
  const rows = useMemo(
    () =>
      bookings
        .filter((b) => b.arrival >= from && b.arrival <= to && !NOT_ARRIVED.includes(b.status))
        .sort((a, b) => String(a.arrival).localeCompare(String(b.arrival)) || String(a.id).localeCompare(String(b.id))),
    [bookings, from, to],
  )

  const cell = (b, key) => {
    const g = guestById.get(b.guestId)
    if (key === 'name') return g?.name ?? b.guestName ?? ''
    if (key === 'phone') return g?.phone ?? ''
    return g?.fields?.[key] ?? g?.[key] ?? ''
  }

  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-3 print:hidden sm:max-w-md">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">{t('register.from')}</span>
          <input className={field} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">{t('register.to')}</span>
          <input className={field} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{t('register.err')}</p>}
      {rows.length === 0 ? (
        <p className="mt-4 text-base text-gray-800">{t('register.empty')}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm text-gray-900">
            <thead>
              <tr>
                {['booking', 'arrival', 'departure', 'room'].map((c) => (
                  <th key={c} className={td}>{t(`register.col.${c}`)}</th>
                ))}
                {fields.map((f) => <th key={f.key} className={td}>{f.label ?? f.key}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td className={td}>{b.ref ?? b.id}</td>
                  <td className={td}>{b.arrival}</td>
                  <td className={td}>{b.departure}</td>
                  <td className={td}>{numberById.get(b.roomId) ?? b.roomId}</td>
                  {fields.map((f) => <td key={f.key} className={td}>{cell(b, f.key)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function GuestRegister() {
  const { hotelId, staff } = useSession()
  if (!isManagerRole(staff?.role)) {
    return <p className="px-4 py-4 text-base text-gray-800">{t('managersOnly')}</p>
  }
  return (
    <section className="px-4 py-4" aria-labelledby="register-title">
      <div className="flex items-center justify-between gap-3">
        <h1 id="register-title" className="text-2xl font-semibold text-gray-900">{t('register.title')}</h1>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] rounded-lg bg-gray-900 px-4 text-base font-medium text-white hover:bg-gray-800 print:hidden"
        >
          {t('register.print')}
        </button>
      </div>
      <GuestTable hotelId={hotelId} />
    </section>
  )
}
