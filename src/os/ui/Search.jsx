import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../state/SessionContext'
import { useBookings } from '../state/useBookings'
import { useRooms } from '../state/useRooms'
import { searchBookings } from '../domain/search'
import { t } from '../i18n/t'

export function Search() {
  const { hotelId } = useSession()
  const { bookings } = useBookings(hotelId)
  const { rooms } = useRooms(hotelId)
  const [q, setQ] = useState('')
  const results = useMemo(() => searchBookings(bookings, rooms, q), [bookings, rooms, q])
  const roomNumber = useMemo(() => new Map(rooms.map((r) => [r.id, r.number])), [rooms])
  const typed = q.trim() !== ''

  return (
    <section className="px-4 py-4" aria-labelledby="search-title">
      <h1 id="search-title" className="text-2xl font-semibold text-gray-900">
        {t('search.title')}
      </h1>
      <label htmlFor="search-input" className="mt-3 block text-sm font-medium text-gray-800">
        {t('search.label')}
      </label>
      <input
        id="search-input"
        type="search"
        autoComplete="off"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200"
      />
      {!typed && <p className="mt-3 text-sm text-gray-700">{t('search.prompt')}</p>}
      {typed && results.length === 0 && <p className="mt-3 text-sm text-gray-900">{t('search.none')}</p>}
      <ul className="mt-3 grid gap-2" aria-live="polite">
        {results.map((b) => (
          <li key={b.id}>
            <Link
              to={`../stay/${b.id}`}
              relative="path"
              className="block min-h-[44px] rounded-xl border border-gray-200 bg-white p-3 hover:bg-gray-50"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-base font-semibold text-gray-900">{b.ref}</span>
                <span className="text-sm font-semibold text-gray-900">{t(`stay.status.${b.status}`)}</span>
              </span>
              <span className="mt-1 block text-sm text-gray-800">
                {[b.guestName, t('conflict.room', { number: roomNumber.get(b.roomId) ?? '?' }), `${b.arrival} to ${b.departure}`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
