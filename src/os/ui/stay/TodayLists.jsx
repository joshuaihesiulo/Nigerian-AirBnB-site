import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useRooms } from '../../state/useRooms'
import { useStayCtx } from '../../state/useStayCtx'
import { bookingsForDay } from '../../domain/stay'
import { lagosToday, nightsBetween } from '../../domain/dates'
import { t } from '../../i18n/t'
import { CheckInConfirmSheet } from './CheckInConfirmSheet'

const contactLink =
  'inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-50'

// The Lagos business date, refreshed while the page stays open past midnight.
function useLagosToday() {
  const [today, setToday] = useState(() => lagosToday())
  useEffect(() => {
    const id = setInterval(() => setToday(lagosToday()), 60000)
    return () => clearInterval(id)
  }, [])
  return today
}

function BookingRow({ booking, roomNumber, onCheckIn }) {
  const nights = nightsBetween(booking.arrival, booking.departure)
  const phone = booking.guestPhone
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-3">
      <Link
        to={`../stay/${booking.id}`}
        relative="path"
        className="block min-h-[44px] rounded-lg text-gray-900 hover:bg-gray-50"
      >
        <span className="block text-sm font-semibold text-gray-700">{booking.ref}</span>
        <span className="block text-lg font-semibold">{booking.guestName}</span>
        <span className="block text-sm text-gray-700">
          {t('today.room', { number: roomNumber })}
          {' · '}
          {nights === 1 ? t('today.night') : t('today.nights', { count: nights })}
        </span>
      </Link>
      <div className="mt-2 flex flex-wrap gap-2">
        {phone && (
          <>
            <a href={`tel:+${phone}`} aria-label={t('today.callFor', { name: booking.guestName })} className={contactLink}>
              {t('today.call')}
            </a>
            <a
              href={`https://wa.me/${phone}`}
              aria-label={t('today.whatsappFor', { name: booking.guestName })}
              className={contactLink}
            >
              {t('today.whatsapp')}
            </a>
          </>
        )}
        {onCheckIn && (
          <button
            type="button"
            aria-label={t('today.checkInFor', { ref: booking.ref })}
            onClick={(e) => onCheckIn(booking, e.currentTarget)}
            className="ml-auto min-h-[44px] rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white hover:bg-primary-600"
          >
            {t('today.checkIn')}
          </button>
        )}
      </div>
    </li>
  )
}

function Section({ id, title, empty, bookings, roomNumber, onCheckIn }) {
  return (
    <section aria-labelledby={id} className="mt-6">
      <h2 id={id} className="text-lg font-semibold text-gray-900">
        {title}
      </h2>
      {bookings.length === 0 ? (
        <p className="mt-2 text-sm text-gray-700">{empty}</p>
      ) : (
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {bookings.map((b) => (
            <BookingRow key={b.id} booking={b} roomNumber={roomNumber(b)} onCheckIn={onCheckIn} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** Today's arrivals, in-house guests and departures, from the live bookings (Lagos date). */
export function TodayLists() {
  const { ctx, hotelId, bookings, bookingsLoading } = useStayCtx()
  const { rooms } = useRooms(hotelId)
  const today = useLagosToday()
  const { arrivals, inHouse, departures } = bookingsForDay(bookings, today)

  const [confirmId, setConfirmId] = useState(null)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const latest = useRef(0)
  const openerRef = useRef(null)
  const headingRef = useRef(null)
  const confirming = arrivals.find((b) => b.id === confirmId) ?? null

  const roomNumber = (b) => rooms.find((r) => r.id === b.roomId)?.number ?? b.roomId

  const returnFocus = useCallback(() => {
    const opener = openerRef.current
    if (opener && opener.isConnected) opener.focus()
    else headingRef.current?.focus()
  }, [])

  const closeConfirm = useCallback(() => setConfirmId(null), [])

  // The sheet has already closed (the batch is queued). Say "Saved on this phone" now and
  // "saved" only when the server acknowledges; a later rejection is shown as an alert.
  function checkedIn(booking, { committed }) {
    const id = ++latest.current
    setConfirmId(null)
    setError(null)
    setNotice(t('checkin.queued', { name: booking.guestName }))
    Promise.resolve(committed).then(
      () => {
        if (id === latest.current) setNotice(t('checkin.saved', { name: booking.guestName }))
      },
      () => {
        setNotice(null)
        setError(t('checkin.saveFailed', { name: booking.guestName }))
      },
    )
  }

  const startCheckIn = (booking, opener) => {
    openerRef.current = opener
    setConfirmId(booking.id)
  }

  return (
    <section className="px-4 py-4" aria-labelledby="today-title">
      <h1 id="today-title" ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-gray-900">
        {t('today.title')}
      </h1>
      <p className="mt-1 text-sm text-gray-700">{t('today.date', { date: today })}</p>

      {error && (
        <div role="alert" className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="min-h-[44px] px-2 font-medium underline">
            {t('board.dismiss')}
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="mt-3 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900">
          {notice}
        </p>
      )}

      {bookingsLoading && <p className="mt-4 text-sm text-gray-700">{t('today.loading')}</p>}

      <Section
        id="today-arrivals"
        title={t('today.arrivals', { count: arrivals.length })}
        empty={t('today.emptyArrivals')}
        bookings={arrivals}
        roomNumber={roomNumber}
        onCheckIn={startCheckIn}
      />
      <Section
        id="today-in-house"
        title={t('today.inHouse', { count: inHouse.length })}
        empty={t('today.emptyInHouse')}
        bookings={inHouse}
        roomNumber={roomNumber}
      />
      <Section
        id="today-departures"
        title={t('today.departures', { count: departures.length })}
        empty={t('today.emptyDepartures')}
        bookings={departures}
        roomNumber={roomNumber}
      />

      {confirming && (
        <CheckInConfirmSheet
          ctx={ctx}
          booking={confirming}
          roomNumber={roomNumber(confirming)}
          onClose={closeConfirm}
          onCheckedIn={(result) => checkedIn(confirming, result)}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
