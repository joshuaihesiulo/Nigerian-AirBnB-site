import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useStayCtx } from '../../state/useStayCtx'
import { useRooms } from '../../state/useRooms'
import { useLedger } from '../../state/useLedger'
import { readDoc } from '../../state/actionBase'
import { guestDoc } from '../../firebase/refs'
import { nightsBetween } from '../../domain/dates'
import { missingFields } from '../../domain/guest'
import { t } from '../../i18n/t'
import { CompleteRegistrationSheet } from './CompleteRegistrationSheet'
import { FolioPanel } from './FolioPanel'
import { Receipt } from './Receipt'
import { StayActionsBar } from './StayActionsBar'

const linkButton =
  'inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-50'

/**
 * One stay: header, folio and the actions valid for its status. After check-out, or from the
 * Receipt button, a print-friendly receipt replaces the page body (the shell hides itself when
 * printing). Writes close their forms when queued; the notice says "Saved on this phone"
 * and only says "saved" once the server acknowledged.
 */
export function StayPage() {
  const { bookingId } = useParams()
  const [search, setSearch] = useSearchParams()
  const { ctx, hotelId, hotel, settings, bookings, bookingsLoading } = useStayCtx()
  const { rooms } = useRooms(hotelId)
  const { entries, loading: ledgerLoading, error: ledgerError } = useLedger(hotelId, { bookingId })

  // "Record payment now" from the board arrives with ?pay=1. Read it once, then clear it so a
  // later re-render or reload does not reopen the form.
  const [payOnOpen] = useState(() => search.get('pay') === '1')
  useEffect(() => {
    if (search.get('pay')) setSearch({}, { replace: true })
    // only on first render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const booking = bookings.find((b) => b.id === bookingId) ?? null
  const guestId = booking?.guestId ?? null

  const [guest, setGuest] = useState({ id: null, fields: {}, loaded: false })
  useEffect(() => {
    let cancelled = false
    if (!guestId) return undefined
    readDoc(guestDoc(hotelId, guestId)).then((doc) => {
      if (!cancelled) setGuest({ id: guestId, fields: { ...(doc?.fields ?? {}) }, loaded: true })
    })
    return () => {
      cancelled = true
    }
  }, [hotelId, guestId])
  const guestReady = guest.loaded && guest.id === guestId

  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [showReceipt, setShowReceipt] = useState(false)
  const [registering, setRegistering] = useState(false)
  const latest = useRef(0)
  const openerRef = useRef(null)

  const returnFocus = useCallback(() => {
    const opener = openerRef.current
    if (opener && opener.isConnected) opener.focus()
  }, [])

  // The sheet has already closed (the batch is queued). Say "Saved on this phone" now and
  // "saved" only when the server acknowledges; a later rejection is shown as an alert.
  function queued(result, what) {
    const id = ++latest.current
    setError(null)
    setNotice(t('stay.queued', { what }))
    Promise.resolve(result.committed).then(
      () => {
        if (id === latest.current) setNotice(t('stay.saved', { what }))
      },
      () => {
        setNotice(null)
        setError(t('stay.saveFailed', { what }))
      },
    )
  }

  if (!booking) {
    return (
      <section className="px-4 py-4">
        <p className="text-base text-gray-900">{bookingsLoading ? t('stay.loading') : t('stay.notFound')}</p>
        <Link to="../today" relative="path" className={`mt-3 ${linkButton}`}>
          {t('stay.backToday')}
        </Link>
      </section>
    )
  }

  const roomNumber = rooms.find((r) => r.id === booking.roomId)?.number ?? booking.roomId
  const nights = nightsBetween(booking.arrival, booking.departure)
  const registrationFields = settings.registrationFields
  const missing = guestReady
    ? missingFields(registrationFields, { ...guest.fields, name: booking.guestName, phone: booking.guestPhone })
    : []
  const canReceipt = booking.status === 'in_house' || booking.status === 'checked_out'

  const notices = (
    <>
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
    </>
  )

  return (
    <section className="px-4 py-4" aria-label={t('stay.pageLabel', { ref: booking.ref })}>
      <div className={showReceipt ? 'hidden' : undefined}>
        <h1 className="text-2xl font-semibold text-gray-900">{`${booking.ref} · ${booking.guestName}`}</h1>
        <p className="mt-1 text-base font-semibold text-gray-900">{t(`stay.status.${booking.status}`)}</p>
        <p className="mt-1 text-sm text-gray-700">{t('today.room', { number: roomNumber })}</p>
        <p className="text-sm text-gray-700">
          {t('stay.dates', { arrival: booking.arrival, departure: booking.departure, count: nights })}
        </p>

        {missing.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            <span className="font-semibold">{t('stay.reg.incomplete')}</span>
            <button
              type="button"
              onClick={(e) => {
                openerRef.current = e.currentTarget
                setRegistering(true)
              }}
              className="min-h-[44px] px-2 font-medium underline"
            >
              {t('stay.reg.complete')}
            </button>
          </div>
        )}

        {!showReceipt && notices}

        {canReceipt && (
          <div className="mt-3">
            <button type="button" onClick={() => setShowReceipt(true)} className={linkButton}>
              {t('receipt.open')}
            </button>
          </div>
        )}

        <StayActionsBar
          ctx={ctx}
          booking={booking}
          entries={entries}
          entriesReady={!ledgerLoading && !ledgerError}
          settings={settings}
          rooms={rooms}
          bookings={bookings}
          roomNumber={roomNumber}
          onQueued={queued}
          onCheckedOut={(result) => {
            queued(result, t('stay.what.checkedOut'))
            setShowReceipt(true)
          }}
        />

        <FolioPanel
          ctx={ctx}
          booking={booking}
          entries={entries}
          settings={settings}
          loading={ledgerLoading}
          error={ledgerError}
          initialPay={payOnOpen}
          onQueued={queued}
        />
      </div>

      {showReceipt && (
        <>
          <div className="print:hidden">{notices}</div>
          <Receipt
            hotelName={hotel?.name}
            booking={booking}
            roomNumber={roomNumber}
            entries={entries}
            accounts={settings.paymentAccounts ?? []}
            onClose={() => setShowReceipt(false)}
          />
        </>
      )}

      {registering && (
        <CompleteRegistrationSheet
          ctx={ctx}
          booking={booking}
          fields={registrationFields}
          initial={guest.fields}
          onSaved={(result, saved) => {
            setRegistering(false)
            setGuest((g) => ({ ...g, fields: { ...g.fields, ...saved } }))
            queued(result, t('stay.what.registration'))
          }}
          onClose={() => setRegistering(false)}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
